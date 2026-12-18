// Boards for a date range picked in the URL (?from=2026-11-14&to=2026-11-15), next to the
// default board for the configured event window. Each range someone is looking at gets its
// own store and poller; ranges nobody has asked for in a while are dropped.

import { startPoller } from "./poller.ts";
import { createStore, type Store } from "./store.ts";
import type { ZettleClient } from "./zettle.ts";

export type Range = { start: string; end?: string };

// Ranges that ended are refetched less often, in case a sale was edited afterwards.
// Under the 3 minutes after which the footer turns red.
const PAST_POLL_S = 120;
// A range is dropped this long after its last request, unless a screen is still connected
const IDLE_MS = 10 * 60_000;
// Every range costs Zettle requests, so a burst of odd URLs cannot fan out without end
const MAX_RANGES = 20;

/**
 * A URL bound as an ISO timestamp. "2026-11-14" means local midnight (Europe/Stockholm in
 * Docker); as `to` it means the end of that day, so from=to=one date shows that day.
 * Anything else must be a date-time Date.parse understands. Throws on garbage.
 */
export function parseBound(value: string, isEnd: boolean): string {
    const day = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
    const date = day ? new Date(Number(day[1]), Number(day[2]) - 1, Number(day[3]) + (isEnd ? 1 : 0)) : new Date(value);
    if (Number.isNaN(date.getTime())) throw new Error(`Invalid date "${value}", expected e.g. 2026-11-14`);
    return date.toISOString();
}

/** The range in a request's ?from and ?to, or null for the default board. Throws on bad input. */
export function rangeFromUrl(url: string): Range | null {
    const params = new URL(url).searchParams;
    const from = params.get("from");
    const to = params.get("to");
    if (!from && !to) return null;
    if (!from) throw new Error("?to needs a ?from");
    const range = { start: parseBound(from, false), end: to ? parseBound(to, true) : undefined };
    if (range.end && range.end <= range.start) throw new Error("?to must be after ?from");
    return range;
}

export function createRangeBoards(zettle: ZettleClient, opts: { productUuid: string; pollIntervalS: number }) {
    type Entry = { store: Store; poller: ReturnType<typeof startPoller>; live: boolean; lastUsed: number };
    const entries = new Map<string, Entry>();

    const drop = (key: string, entry: Entry) => {
        clearInterval(entry.poller.timer);
        entries.delete(key);
    };

    setInterval(() => {
        const now = Date.now();
        for (const [key, entry] of entries) {
            if (entry.store.listenerCount() === 0 && now - entry.lastUsed > IDLE_MS) drop(key, entry);
        }
    }, 60_000).unref();

    return {
        /** The store for `range`, syncing from Zettle from the first request on */
        get(range: Range): Store {
            const key = `${range.start}|${range.end ?? ""}`;
            const existing = entries.get(key);
            if (existing) {
                existing.lastUsed = Date.now();
                return existing.store;
            }
            if (entries.size >= MAX_RANGES) {
                // Make room by dropping the least recently used range nobody is watching
                const idle = [...entries].filter(([, e]) => e.store.listenerCount() === 0).sort(([, a], [, b]) => a.lastUsed - b.lastUsed)[0];
                if (!idle) throw new Error("Too many date ranges in use, try again later");
                drop(...idle);
            }
            const live = !range.end || Date.parse(range.end) > Date.now();
            const store = createStore();
            const poller = startPoller(store, zettle, {
                productUuid: opts.productUuid,
                eventStart: () => range.start,
                eventEnd: range.end,
                intervalS: live ? opts.pollIntervalS : PAST_POLL_S,
                label: `range ${key}`,
            });
            entries.set(key, { store, poller, live, lastUsed: Date.now() });
            return store;
        },

        /** Called on a webhook purchase: ranges that include now sync at once */
        syncLive() {
            for (const entry of entries.values()) if (entry.live) void entry.poller.syncNow();
        },
    };
}

export type RangeBoards = ReturnType<typeof createRangeBoards>;
