// The latest snapshot from Zettle, kept in memory. Zettle is the source of truth:
// the poller refetches the whole event window every minute and replaces everything here.

import { logoFor } from "./logos.ts";
import type { BoardView, Committee, Donation, Donor, Leaderboard } from "./types.ts";

/** One row from a purchase, e.g. an alumniskatt */
export type Row = {
    timestamp: string;
    /** The variant, or the product on a board grouped by product */
    groupUuid: string;
    groupName: string;
    purchaserRaw: string;
    purchaserKey: string;
    amount: number; // öre
};

/** What the board ranks: a committee (variant), or e.g. a cocktail (product) */
/** A row on the board. `image` is its picture in Zettle, used instead of a logo. */
export type Group = { uuid: string; name: string; image?: string };

type LogoFor = (name: string) => string;

const TOP_DONORS = 10;
const RECENT_DONATIONS = 8;

/** Zettle's "2026-10-24T19:00:00.000+0000" → "2026-10-24T19:00:00.000Z", which every browser parses */
export function isoTimestamp(timestamp: string): string {
    const date = new Date(timestamp.replace(/([+-]\d{2})(\d{2})$/, "$1:$2"));
    return Number.isNaN(date.getTime()) ? timestamp : date.toISOString();
}

/**
 * The newest rows as donations. Ids are built from the row itself, since Zettle refetches
 * give no row ids, plus a counter for identical rows, so they stay the same between syncs.
 */
export function recentDonations(rows: Row[], committeeName: (row: Row) => string, logo: LogoFor = logoFor): Donation[] {
    const seen = new Map<string, number>();
    const donations = rows.map((row) => {
        const timestamp = isoTimestamp(row.timestamp);
        const key = `${timestamp}|${row.groupUuid}|${row.purchaserKey}|${row.amount}`;
        const n = seen.get(key) ?? 0;
        seen.set(key, n + 1);
        const committee = committeeName(row);
        return { id: `${key}|${n}`, name: row.purchaserRaw, committee, logo: logo(committee), amount: row.amount, timestamp };
    });
    return donations.sort((a, b) => b.timestamp.localeCompare(a.timestamp)).slice(0, RECENT_DONATIONS);
}

/** Swedish alphabetical order, so Å, Ä and Ö come last */
export const bySwedishName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, "sv");

/** Sums the rows per committee and per donor. Every row is one donation. */
export function computeLeaderboard(
    groups: Group[],
    rows: Row[],
    logo: LogoFor = logoFor,
): Omit<Leaderboard, "board" | "updatedAt" | "lastError"> {
    // A group's own picture from Zettle wins over the logo
    const images = new Map(groups.filter((g) => g.image).map((g) => [g.name, g.image!]));
    const pick = logo;
    logo = (name) => images.get(name) ?? pick(name);
    // Every committee is listed, even at 0 kr, so empty ones get shamed too. Rows for a
    // variant that has since been removed from the product still count, under their own name.
    // Groups with the same name are one row, e.g. two products that are both "Mojito" once
    // the prefix is gone.
    const current = new Map(groups.map((g) => [g.uuid, g.name]));
    const keyOf = (row: Row) => (current.get(row.groupUuid) ?? row.groupName).toLowerCase();
    const committees = new Map<string, { name: string; total: number; donations: number }>();
    for (const g of groups) {
        if (!committees.has(g.name.toLowerCase())) committees.set(g.name.toLowerCase(), { name: g.name, total: 0, donations: 0 });
    }

    const donors = new Map<
        string,
        { name: string; lastSeen: string; total: number; donations: number; byCommittee: Map<string, { name: string; total: number }> }
    >();

    for (const row of rows) {
        const key = keyOf(row);
        let committee = committees.get(key);
        if (!committee) {
            committee = { name: row.groupName, total: 0, donations: 0 };
            committees.set(key, committee);
        }
        committee.total += row.amount;
        committee.donations++;

        if (!row.purchaserKey) continue;
        let donor = donors.get(row.purchaserKey);
        if (!donor) {
            donor = { name: row.purchaserRaw, lastSeen: row.timestamp, total: 0, donations: 0, byCommittee: new Map() };
            donors.set(row.purchaserKey, donor);
        }
        // Show the most recently typed spelling of the name
        if (row.timestamp >= donor.lastSeen) {
            donor.name = row.purchaserRaw;
            donor.lastSeen = row.timestamp;
        }
        donor.total += row.amount;
        donor.donations++;
        const given = donor.byCommittee.get(key) ?? { name: committee.name, total: 0 };
        given.total += row.amount;
        donor.byCommittee.set(key, given);
    }

    const committeeList: Committee[] = [...committees.values()]
        // Ties, such as everyone in Skamvrån at 0 kr, in alphabetical order
        .sort((a, b) => b.total - a.total || bySwedishName(a, b))
        .map(({ name, total, donations }) => ({ name, logo: logo(name), total, donations }));

    const donorList: Donor[] = [...donors.values()]
        .sort((a, b) => b.total - a.total)
        .slice(0, TOP_DONORS)
        .map(({ name, total, donations, byCommittee }) => {
            const favourite = [...byCommittee.values()].reduce((best, c) => (c.total > best.total ? c : best));
            return { name, total, donations, favourite: favourite.name, favouriteLogo: logo(favourite.name) };
        });

    return {
        total: rows.reduce((sum, r) => sum + r.amount, 0),
        donations: rows.length,
        committees: committeeList,
        donors: donorList,
        recent: recentDonations(rows, (row) => committees.get(keyOf(row))!.name, logo),
    };
}

/**
 * `board` is what the screens are told about the board (title, texts), read on every
 * snapshot. `logo` picks each group's logo, e.g. initials on a cocktail board.
 */
export function createStore(opts: { board: () => BoardView; logo?: LogoFor }) {
    let groups: Group[] = [];
    let rows: Row[] = [];
    let updatedAt: string | null = null;
    let lastError: string | null = null;
    const listeners = new Set<() => void>();
    const notify = () => listeners.forEach((listener) => listener());
    // Settles on the first sync, whether it worked or not
    let settle = () => {};
    const ready = new Promise<void>((resolve) => (settle = resolve));

    return {
        /** A fresh snapshot from Zettle replaces everything */
        replace(nextGroups: Group[], nextRows: Row[]) {
            groups = nextGroups;
            rows = nextRows;
            updatedAt = new Date().toISOString();
            lastError = null;
            settle();
            notify();
        },

        markError(message: string) {
            lastError = message;
            settle();
            notify();
        },

        /** Waits for the first sync, but at most `ms`, so a new board doesn't flash up empty */
        whenReady(ms: number): Promise<void> {
            return Promise.race([ready, Bun.sleep(ms)]);
        },

        /** Calls `listener` after every change. Returns a function that unsubscribes. */
        subscribe(listener: () => void) {
            listeners.add(listener);
            return () => listeners.delete(listener);
        },

        /** How many subscribers there are, e.g. screens connected to /api/events */
        listenerCount() {
            return listeners.size;
        },

        leaderboard(): Leaderboard {
            return { board: opts.board(), updatedAt, lastError, ...computeLeaderboard(groups, rows, opts.logo) };
        },
    };
}

export type Store = ReturnType<typeof createStore>;
