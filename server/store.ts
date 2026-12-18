// The latest snapshot from Zettle, kept in memory. Zettle is the source of truth:
// the poller refetches the whole event window every minute and replaces everything here.

import { logoFor } from "./logos.ts";
import type { Committee, Donation, Donor, Leaderboard } from "./types.ts";

/** One alumniskatt row from a purchase */
export type Row = {
    timestamp: string;
    variantUuid: string;
    variantName: string;
    purchaserRaw: string;
    purchaserKey: string;
    amount: number; // öre
};

export type CommitteeVariant = { uuid: string; name: string };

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
export function recentDonations(rows: Row[], committeeName: (row: Row) => string): Donation[] {
    const seen = new Map<string, number>();
    const donations = rows.map((row) => {
        const timestamp = isoTimestamp(row.timestamp);
        const key = `${timestamp}|${row.variantUuid}|${row.purchaserKey}|${row.amount}`;
        const n = seen.get(key) ?? 0;
        seen.set(key, n + 1);
        const committee = committeeName(row);
        return { id: `${key}|${n}`, name: row.purchaserRaw, committee, logo: logoFor(committee), amount: row.amount, timestamp };
    });
    return donations.sort((a, b) => b.timestamp.localeCompare(a.timestamp)).slice(0, RECENT_DONATIONS);
}

/** Swedish alphabetical order, so Å, Ä and Ö come last */
export const bySwedishName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, "sv");

/** Sums the rows per committee and per donor. Every row is one donation. */
export function computeLeaderboard(
    variants: CommitteeVariant[],
    rows: Row[],
): Omit<Leaderboard, "updatedAt" | "lastError"> {
    // Every committee is listed, even at 0 kr, so empty ones get shamed too. Rows for a
    // variant that has since been removed from the product still count, under their own name.
    const committees = new Map<string, { name: string; total: number; donations: number }>();
    for (const v of variants) committees.set(v.uuid, { name: v.name, total: 0, donations: 0 });

    const donors = new Map<
        string,
        { name: string; lastSeen: string; total: number; donations: number; byCommittee: Map<string, { name: string; total: number }> }
    >();

    for (const row of rows) {
        let committee = committees.get(row.variantUuid);
        if (!committee) {
            committee = { name: row.variantName, total: 0, donations: 0 };
            committees.set(row.variantUuid, committee);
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
        const given = donor.byCommittee.get(row.variantUuid) ?? { name: committee.name, total: 0 };
        given.total += row.amount;
        donor.byCommittee.set(row.variantUuid, given);
    }

    const committeeList: Committee[] = [...committees.values()]
        // Ties, such as everyone in Skamvrån at 0 kr, in alphabetical order
        .sort((a, b) => b.total - a.total || bySwedishName(a, b))
        .map(({ name, total, donations }) => ({ name, logo: logoFor(name), total, donations }));

    const donorList: Donor[] = [...donors.values()]
        .sort((a, b) => b.total - a.total)
        .slice(0, TOP_DONORS)
        .map(({ name, total, donations, byCommittee }) => {
            const favourite = [...byCommittee.values()].reduce((best, c) => (c.total > best.total ? c : best));
            return { name, total, donations, favourite: favourite.name, favouriteLogo: logoFor(favourite.name) };
        });

    return {
        total: rows.reduce((sum, r) => sum + r.amount, 0),
        donations: rows.length,
        committees: committeeList,
        donors: donorList,
        recent: recentDonations(rows, (row) => committees.get(row.variantUuid)!.name),
    };
}

export function createStore() {
    let variants: CommitteeVariant[] = [];
    let rows: Row[] = [];
    let updatedAt: string | null = null;
    let lastError: string | null = null;
    const listeners = new Set<() => void>();
    const notify = () => listeners.forEach((listener) => listener());

    return {
        /** A fresh snapshot from Zettle replaces everything */
        replace(nextVariants: CommitteeVariant[], nextRows: Row[]) {
            variants = nextVariants;
            rows = nextRows;
            updatedAt = new Date().toISOString();
            lastError = null;
            notify();
        },

        markError(message: string) {
            lastError = message;
            notify();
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
            return { updatedAt, lastError, ...computeLeaderboard(variants, rows) };
        },
    };
}

export type Store = ReturnType<typeof createStore>;
