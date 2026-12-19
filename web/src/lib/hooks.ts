import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import type { Donation, Leaderboard } from "../../../server/types.ts";
import { request } from "./api.ts";

/**
 * The leaderboard, pushed by the server at `eventsUrl` the moment it changes. Polling
 * `url` every `refreshMs` is the fallback, while the event stream reconnects.
 * `data` is null until the first response. `missing` is the server's message while
 * there is no such board, e.g. before the first one is made.
 */
export function useLeaderboard(url: string, eventsUrl: string, refreshMs: number) {
    const [data, setData] = useState<Leaderboard | null>(null);
    const [missing, setMissing] = useState<string | null>(null);

    useEffect(() => {
        let cancelled = false;
        const load = async () => {
            try {
                const res = await fetch(url);
                if (cancelled) return;
                if (res.ok) {
                    setData(await res.json());
                    setMissing(null);
                } else if (res.status === 404) {
                    setMissing(((await res.json()) as { error?: string }).error ?? "Tavlan finns inte");
                }
            } catch (e) {
                console.error(e);
            }
        };
        load();
        const timer = setInterval(load, refreshMs);
        return () => {
            cancelled = true;
            clearInterval(timer);
        };
    }, [url, refreshMs]);

    // EventSource reconnects by itself if the connection drops, but gives up on an error
    // response: while the board is missing, the poll above notices when it turns up
    const exists = missing === null;
    useEffect(() => {
        if (!exists) return;
        const events = new EventSource(eventsUrl);
        events.onmessage = (e) => setData(JSON.parse(e.data));
        return () => events.close();
    }, [eventsUrl, exists]);

    return { data, missing };
}

/**
 * POSTs `body()` to `url` and keeps the answer: again whenever `key` changes, and every
 * `refreshMs` if given. After the first answer, a change waits `debounceMs`, e.g. for a
 * pause in typing. The last answer stays while the next one loads. Nothing while `url` is null.
 */
export function usePosted<T>(url: string | null, body: () => unknown, key: string, opts: { refreshMs?: number; debounceMs?: number } = {}) {
    const [data, setData] = useState<T | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [loading, setLoading] = useState(false);
    const latest = useRef(body);
    latest.current = body;
    const loaded = useRef(false);

    useEffect(() => {
        if (!url) {
            setData(null);
            return;
        }
        let cancelled = false;
        setLoading(true);
        const load = async () => {
            try {
                const answer = await request<T>("POST", url, latest.current());
                if (cancelled) return;
                setData(answer);
                setError(null);
                loaded.current = true;
            } catch (e) {
                if (!cancelled) setError(e instanceof Error ? e.message : String(e));
            } finally {
                if (!cancelled) setLoading(false);
            }
        };
        const first = setTimeout(load, loaded.current ? (opts.debounceMs ?? 0) : 0);
        const timer = opts.refreshMs ? setInterval(load, opts.refreshMs) : undefined;
        return () => {
            cancelled = true;
            clearTimeout(first);
            clearInterval(timer);
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [url, key]);

    return { data, error, loading };
}

export type Bump = { id: number; delta: number };

/**
 * Reports when a total grows, so the caller can flash and show "+15 kr".
 * When `identity` changes (a new leader) it still bumps, but without a delta.
 * Each bump gets a new id, used as a React key to restart the animation.
 */
export function useBump(total: number, identity = ""): Bump | null {
    const previous = useRef<{ total: number; identity: string } | null>(null);
    const [bump, setBump] = useState<Bump | null>(null);

    useEffect(() => {
        const last = previous.current;
        previous.current = { total, identity };
        if (last && total > last.total) {
            const delta = last.identity === identity ? total - last.total : 0;
            setBump((b) => ({ id: (b?.id ?? 0) + 1, delta }));
        }
    }, [total, identity]);

    return bump;
}

/**
 * Counts how often `value` has changed since the first render, e.g. a new leader.
 * Used as a React key to replay an animation on every change.
 */
export function useChangeCount(value: string): number {
    const previous = useRef(value);
    const [count, setCount] = useState(0);
    useEffect(() => {
        if (previous.current !== value) setCount((c) => c + 1);
        previous.current = value;
    }, [value]);
    return count;
}

export type Climb = { id: number; by: number };

/** Reports when a row moves up the list, and by how many places */
export function useClimb(rank: number): Climb | null {
    const previous = useRef(rank);
    const [climb, setClimb] = useState<Climb | null>(null);
    useEffect(() => {
        if (rank < previous.current) {
            const by = previous.current - rank;
            setClimb((c) => ({ id: (c?.id ?? 0) + 1, by }));
        }
        previous.current = rank;
    }, [rank]);
    return climb;
}

// How long each celebration is on screen, and how many can wait their turn.
// Zettle is polled every minute, so a few donations often arrive at once.
const CELEBRATION_MS = 4500;
const MAX_QUEUED = 4;

/**
 * The donation to celebrate right now, if any. Donations already there when the
 * page loads are not celebrated; new ones are shown one at a time, oldest first.
 */
export function useCelebration(recent: Donation[] | undefined): Donation | null {
    const seen = useRef<Set<string> | null>(null);
    const [queue, setQueue] = useState<Donation[]>([]);

    useEffect(() => {
        if (!recent) return;
        if (!seen.current) {
            seen.current = new Set(recent.map((d) => d.id));
            return;
        }
        const fresh = recent.filter((d) => !seen.current!.has(d.id)).reverse();
        for (const d of fresh) seen.current.add(d.id);
        if (fresh.length > 0) setQueue((q) => [...q, ...fresh].slice(-MAX_QUEUED));
    }, [recent]);

    const current = queue[0] ?? null;
    useEffect(() => {
        if (!current) return;
        const timer = setTimeout(() => setQueue((q) => q.slice(1)), CELEBRATION_MS);
        return () => clearTimeout(timer);
    }, [current]);

    return current;
}

/** The current time, updated every `intervalMs`. */
export function useNow(intervalMs: number): number {
    const [now, setNow] = useState(Date.now());
    useEffect(() => {
        const timer = setInterval(() => setNow(Date.now()), intervalMs);
        return () => clearInterval(timer);
    }, [intervalMs]);
    return now;
}

/** Shrinking stops here and rows are hidden instead, so the text stays readable from afar */
const FIT_BEFORE_CUTTING = 0.8;
/** The smallest the layout gets, if hiding rows was not enough */
const FIT_MIN = 0.5;
/** Rows a list keeps however little room there is */
const KEEP_ROWS = 3;

/**
 * Makes the page fit the screen without scrolling: shrinks the layout a little (via the
 * --fit CSS variable), then hides the last rows of the lists marked data-fit-cut, from
 * the longest list first, then shrinks further if that wasn't enough. A list with
 * data-fit-rows also gets --rows (rows per column, when split in two) for what is left.
 * Reruns when `deps` change, on resize and once webfonts load.
 */
export function useFitToScreen(ref: RefObject<HTMLElement | null>, deps: unknown[]) {
    const fit = useCallback(() => {
        const el = ref.current;
        if (!el) return;
        const root = document.documentElement;
        const overflows = () => root.scrollHeight > innerHeight + 1;
        const lists = [...el.querySelectorAll<HTMLElement>("[data-fit-cut]")];
        const shown = (list: HTMLElement) => [...list.children].filter((c) => !c.hasAttribute("data-cut"));
        const setRows = (list: HTMLElement) => {
            if (list.hasAttribute("data-fit-rows")) list.style.setProperty("--rows", String(Math.max(1, Math.ceil(shown(list).length / 2))));
        };
        // Start over from everything shown at full size
        for (const list of lists) {
            for (const row of list.querySelectorAll(":scope > [data-cut]")) row.removeAttribute("data-cut");
            setRows(list);
        }
        let value = 1;
        el.style.setProperty("--fit", String(value));
        const shrink = (floor: number) => {
            while (overflows() && value > floor + 0.001) {
                value -= 0.05;
                el.style.setProperty("--fit", value.toFixed(2));
            }
        };
        shrink(FIT_BEFORE_CUTTING);
        while (overflows()) {
            const longest = lists.map((list) => ({ list, rows: shown(list) })).toSorted((a, b) => b.rows.length - a.rows.length)[0];
            if (!longest || longest.rows.length <= KEEP_ROWS) break;
            longest.rows.at(-1)!.setAttribute("data-cut", "");
            setRows(longest.list);
        }
        shrink(FIT_MIN);
    }, [ref]);

    // eslint-disable-next-line react-hooks/exhaustive-deps
    useLayoutEffect(fit, deps);

    useEffect(() => {
        addEventListener("resize", fit);
        document.fonts.ready.then(fit);
        // Also when the page changes size by itself: a theme that loads late, or its
        // webfonts arriving. Fitting ends at the same size, so it doesn't loop.
        const observer = new ResizeObserver(() => fit());
        observer.observe(document.body);
        document.fonts.addEventListener("loadingdone", fit);
        return () => {
            removeEventListener("resize", fit);
            observer.disconnect();
            document.fonts.removeEventListener("loadingdone", fit);
        };
    }, [fit]);
}
