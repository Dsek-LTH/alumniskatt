// One store and poller per board and period that someone is looking at: the configured
// event window (EVENT_START/EVENT_END), or a date range picked in the URL
// (?from=2026-11-14&to=2026-11-15). Feeds nobody has asked for in a while are dropped,
// except the active board's event window, which always runs.

import { logoFor, initialsLogo } from "./logos.ts";
import { startPoller } from "./poller.ts";
import { HttpError } from "./server.ts";
import { createStore, type Store } from "./store.ts";
import type { BoardConfig, BoardView } from "./types.ts";
import type { ZettleClient } from "./zettle.ts";

export type Range = { start: string; end?: string };

// Ranges that ended are refetched less often, in case a sale was edited afterwards.
// Under the 3 minutes after which the footer turns red.
const PAST_POLL_S = 120;
// A feed is dropped this long after its last request, unless a screen is still connected
const IDLE_MS = 10 * 60_000;
// Every feed costs Zettle requests, so a burst of odd URLs cannot fan out without end
const MAX_FEEDS = 20;

/**
 * A URL bound as an ISO timestamp. "2026-11-14" means local midnight (Europe/Stockholm in
 * Docker); as `to` it means the end of that day, so from=to=one date shows that day.
 * Anything else must be a date-time Date.parse understands. Throws on garbage.
 */
export function parseBound(value: string, isEnd: boolean): string {
    const day = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
    const date = day ? new Date(Number(day[1]), Number(day[2]) - 1, Number(day[3]) + (isEnd ? 1 : 0)) : new Date(value);
    if (Number.isNaN(date.getTime())) throw new HttpError(400, `Invalid date "${value}", expected e.g. 2026-11-14`);
    return date.toISOString();
}

/** The range in a request's ?from and ?to, or null for the event window. Throws on bad input. */
export function rangeFromUrl(url: string): Range | null {
    const params = new URL(url).searchParams;
    const from = params.get("from");
    const to = params.get("to");
    if (!from && !to) return null;
    if (!from) throw new HttpError(400, "?to needs a ?from");
    const range = { start: parseBound(from, false), end: to ? parseBound(to, true) : undefined };
    if (range.end && range.end <= range.start) throw new HttpError(400, "?to must be after ?from");
    return range;
}

export const boardView = ({ id, title, showDonors, theme, texts }: BoardConfig): BoardView => ({ id, title, showDonors, theme, texts });

export function createFeeds(
    zettle: ZettleClient,
    opts: {
        pollIntervalS: number;
        /** The configured event window, re-read on every poll so "today" rolls over */
        eventStart: () => string;
        eventEnd?: string;
        /** The board on /, whose event window is never dropped */
        activeId: () => string;
    },
) {
    type Entry = { board: BoardConfig; range: Range | null; store: Store; poller: ReturnType<typeof startPoller>; lastUsed: number };
    const entries = new Map<string, Entry>();

    const drop = (key: string, entry: Entry) => {
        clearInterval(entry.poller.timer);
        entries.delete(key);
    };
    const pinned = (entry: Entry) => !entry.range && entry.board.id === opts.activeId();
    const idle = (entry: Entry) => !pinned(entry) && entry.store.listenerCount() === 0;
    const end = (entry: Entry) => (entry.range ? entry.range.end : opts.eventEnd);
    const live = (entry: Entry) => {
        const e = end(entry);
        return !e || Date.parse(e) > Date.now();
    };

    setInterval(() => {
        const now = Date.now();
        for (const [key, entry] of entries) {
            if (idle(entry) && now - entry.lastUsed > IDLE_MS) drop(key, entry);
        }
    }, 60_000).unref();

    return {
        /** The store for `board` over `range` (or the event window), syncing from the first request on */
        get(board: BoardConfig, range: Range | null): Store {
            const key = `${board.id}|${range ? `${range.start}|${range.end ?? ""}` : "event"}`;
            const existing = entries.get(key);
            if (existing) {
                existing.lastUsed = Date.now();
                return existing.store;
            }
            if (entries.size >= MAX_FEEDS) {
                // Make room by dropping the least recently used feed nobody is watching
                const oldest = [...entries].filter(([, e]) => idle(e)).sort(([, a], [, b]) => a.lastUsed - b.lastUsed)[0];
                if (!oldest) throw new HttpError(503, "Too many boards and date ranges in use, try again later");
                drop(...oldest);
            }
            const view = boardView(board);
            const logo = board.logos ? logoFor : initialsLogo;
            const store = createStore({ board: () => view, logo });
            const entry = { board, range, store, lastUsed: Date.now() } as Entry;
            const ended = !live(entry);
            entry.poller = startPoller(store, zettle, {
                board,
                eventStart: range ? () => range.start : opts.eventStart,
                eventEnd: end(entry),
                intervalS: ended ? PAST_POLL_S : opts.pollIntervalS,
                label: key,
            });
            entries.set(key, entry);
            return store;
        },

        /** After a board is changed or deleted: its feeds start over on the next request */
        dropBoard(id: string) {
            for (const [key, entry] of entries) if (entry.board.id === id) drop(key, entry);
        },

        /** Drops the feeds of every board `match` accepts, e.g. old previews */
        dropWhere(match: (boardId: string) => boolean) {
            for (const [key, entry] of entries) if (match(entry.board.id)) drop(key, entry);
        },

        /** True if a running feed counts this product, so its purchases are worth a sync */
        tracks(productUuid: string): boolean {
            return [...entries.values()].some((e) => e.board.productUuids.includes(productUuid));
        },

        /** Called on a webhook purchase: feeds that include now sync at once */
        syncLive() {
            for (const entry of entries.values()) if (live(entry)) void entry.poller.syncNow();
        },
    };
}

export type Feeds = ReturnType<typeof createFeeds>;
