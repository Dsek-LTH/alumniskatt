// The latest snapshot from Zettle, kept in memory. Zettle is the source of truth:
// the poller refetches the whole event window every minute and replaces everything here.

import { initialsLogo } from "./logos.ts";
import type { BoardView, Committee, Donor, Leaderboard, Measure, Sale, SalesList } from "./types.ts";

/** One row from a purchase */
export type Row = {
    timestamp: string;
    /** The variant, or the product on a board grouped by product */
    groupUuid: string;
    groupName: string;
    purchaserRaw: string;
    purchaserKey: string;
    amount: number; // öre
    /** Items sold on the row, e.g. 2 for two drinks */
    quantity: number;
};

/** A row on the board: a variant, or a product. `image` is its picture in Zettle, if it has one. */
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
 * Every row as a sale, newest first, under the name `rowName` gives its row. Ids are
 * built from the row itself, since Zettle refetches give no row ids, plus a counter for
 * identical rows, so they stay the same between syncs.
 */
function salesOf(rows: Row[], rowName: (row: Row) => string): Sale[] {
    const seen = new Map<string, number>();
    const sales = rows.map((row) => {
        const timestamp = isoTimestamp(row.timestamp);
        const key = `${timestamp}|${row.groupUuid}|${row.purchaserKey}|${row.amount}`;
        const n = seen.get(key) ?? 0;
        seen.set(key, n + 1);
        return { id: `${key}|${n}`, timestamp, name: row.purchaserRaw, row: rowName(row), quantity: row.quantity, amount: row.amount };
    });
    return sales.sort((a, b) => b.timestamp.localeCompare(a.timestamp));
}

/** The name a row has on the board now: its group's current name, or the one it was sold under */
const currentName = (groups: Group[]) => {
    const names = new Map(groups.map((g) => [g.uuid, g.name]));
    return (row: Row) => names.get(row.groupUuid) ?? row.groupName;
};

/** Swedish alphabetical order, so Å, Ä and Ö come last */
export const bySwedishName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, "sv");

type Tally = { total: number; quantity: number };
const tally = (): Tally => ({ total: 0, quantity: 0 });
const add = (t: Tally, row: Row) => {
    t.total += row.amount;
    t.quantity += row.quantity;
};

/**
 * Sums the rows per committee and per donor. Every row is one donation. Everything is
 * ranked by `rankBy`: kronor, or items sold.
 */
export function computeLeaderboard(
    groups: Group[],
    rows: Row[],
    rankBy: Measure = "amount",
    fallbackLogo: LogoFor = initialsLogo,
): Omit<Leaderboard, "board" | "updatedAt" | "lastError"> {
    const score = (t: Tally) => (rankBy === "quantity" ? t.quantity : t.total);
    const measured = (t: Tally) => ({ total: t.total, quantity: t.quantity, score: score(t) });
    // A group's own picture from Zettle wins over the initials
    const images = new Map(groups.filter((g) => g.image).map((g) => [g.name, g.image!]));
    const logo = (name: string) => images.get(name) ?? fallbackLogo(name);
    // Every committee is listed, even at 0 kr, so empty ones get shamed too. Rows for a
    // variant that has since been removed from the product still count, under their own name.
    // Groups with the same name are one row, e.g. two products that are both "Mojito" once
    // the prefix is gone.
    const nameOf = currentName(groups);
    const keyOf = (row: Row) => nameOf(row).toLowerCase();
    const committees = new Map<string, Tally & { name: string; donations: number }>();
    for (const g of groups) {
        if (!committees.has(g.name.toLowerCase())) committees.set(g.name.toLowerCase(), { name: g.name, donations: 0, ...tally() });
    }

    const donors = new Map<
        string,
        Tally & { name: string; lastSeen: string; donations: number; byCommittee: Map<string, Tally & { name: string }> }
    >();

    for (const row of rows) {
        const key = keyOf(row);
        let committee = committees.get(key);
        if (!committee) {
            committee = { name: row.groupName, donations: 0, ...tally() };
            committees.set(key, committee);
        }
        add(committee, row);
        committee.donations++;

        if (!row.purchaserKey) continue;
        let donor = donors.get(row.purchaserKey);
        if (!donor) {
            donor = { name: row.purchaserRaw, lastSeen: row.timestamp, donations: 0, byCommittee: new Map(), ...tally() };
            donors.set(row.purchaserKey, donor);
        }
        // Show the most recently typed spelling of the name
        if (row.timestamp >= donor.lastSeen) {
            donor.name = row.purchaserRaw;
            donor.lastSeen = row.timestamp;
        }
        add(donor, row);
        donor.donations++;
        const given = donor.byCommittee.get(key) ?? { name: committee.name, ...tally() };
        add(given, row);
        donor.byCommittee.set(key, given);
    }

    const committeeList: Committee[] = [...committees.values()]
        // Ties, such as everyone in Skamvrån at 0 kr, in alphabetical order
        .sort((a, b) => score(b) - score(a) || bySwedishName(a, b))
        .map((c) => ({ name: c.name, logo: logo(c.name), donations: c.donations, ...measured(c) }));

    const donorList: Donor[] = [...donors.values()]
        .sort((a, b) => score(b) - score(a))
        .slice(0, TOP_DONORS)
        .map((d) => {
            const favourite = [...d.byCommittee.values()].reduce((best, c) => (score(c) > score(best) ? c : best));
            return { name: d.name, donations: d.donations, ...measured(d), favourite: favourite.name, favouriteLogo: logo(favourite.name) };
        });

    const all = tally();
    for (const row of rows) add(all, row);
    return {
        ...measured(all),
        donations: rows.length,
        committees: committeeList,
        donors: donorList,
        recent: salesOf(rows, (row) => committees.get(keyOf(row))!.name)
            .slice(0, RECENT_DONATIONS)
            .map(({ row, ...sale }) => ({ ...sale, committee: row, logo: logo(row) })),
    };
}

const MAX_SALES = 5000;

/** Every row as a sale, newest first, under its row's current name (as on the board) */
export function salesList(groups: Group[], rows: Row[]): Omit<SalesList, "updatedAt" | "lastError"> {
    const sales = salesOf(rows, currentName(groups));
    return {
        sales: sales.slice(0, MAX_SALES),
        truncated: sales.length > MAX_SALES,
        count: rows.length,
        quantity: rows.reduce((sum, r) => sum + r.quantity, 0),
        total: rows.reduce((sum, r) => sum + r.amount, 0),
    };
}

/** `board` is what the screens are told about the board (title, texts), read on every snapshot */
export function createStore(opts: { board: () => BoardView }) {
    let groups: Group[] = [];
    let rows: Row[] = [];
    let updatedAt: string | null = null;
    let lastError: string | null = null;
    // Worked out once per snapshot, however many screens are watching
    let leaderboard: Leaderboard | null = null;
    const listeners = new Set<() => void>();
    const notify = () => {
        leaderboard = null;
        listeners.forEach((listener) => listener());
    };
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

        /** Every sale in the snapshot, for the hub's sales list */
        sales(): SalesList {
            return { updatedAt, lastError, ...salesList(groups, rows) };
        },

        /** When the last sync landed, and the error if the latest one failed, e.g. for /health */
        status() {
            return { updatedAt, lastError };
        },

        leaderboard(): Leaderboard {
            if (!leaderboard) {
                const board = opts.board();
                leaderboard = { board, updatedAt, lastError, ...computeLeaderboard(groups, rows, board.rankBy) };
            }
            return leaderboard;
        },
    };
}

export type Store = ReturnType<typeof createStore>;
