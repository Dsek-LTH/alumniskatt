import { MotionConfig } from "motion/react";
import { Suspense, useEffect, useRef, useState } from "react";
import { boardView, DEFAULT_TEXTS, salesKey } from "../../../server/presets.ts";
import type { BoardConfig, Leaderboard as Data } from "../../../server/types.ts";
import { useCelebration, useFitToScreen, useLeaderboard, usePosted } from "../lib/hooks.ts";
import { MeasureContext } from "../lib/measure.tsx";
import { TextsContext } from "../lib/texts.tsx";
import { themeById } from "../themes/index.ts";
import type { Mode } from "../themes/types.ts";

export type { Mode };

/** A date range from the URL: the query string for the API, and how the footer shows it */
export type Range = { query: string; label: string };

/** `board` is a board id from /b/<id>, or null for the one picked in the hub */
type Props = { mode: Mode; demo: boolean; refreshMs: number; range: Range | null; board: string | null };

export function Leaderboard({ mode, demo, refreshMs, range, board }: Props) {
    const api = demo ? "/demo/api" : "/api";
    // The demo has no history and only one board, so it ignores both
    const params = new URLSearchParams(demo ? "" : range?.query);
    if (board && !demo) params.set("board", board);
    const query = params.size > 0 ? `?${params}` : "";
    const { data, missing } = useLeaderboard(`${api}/leaderboard${query}`, `${api}/events${query}`, refreshMs);
    if (missing) return <NoBoard named={!!board} />;

    // Starts over when the hub switches the screens to another board, so the new
    // board's donations aren't celebrated as if they had just come in
    return <Screen key={data?.board.id ?? ""} data={data} mode={mode} label={demo ? "Demo" : (range?.label ?? "Live")} />;
}

/** Instead of the board, when there is none yet, or none with the id in the URL */
function NoBoard({ named }: { named: boolean }) {
    return (
        <div className="no-board">
            <h1>{named ? "Tavlan finns inte" : "Ingen tavla än"}</h1>
            <p>
                {named ? "Den kan ha tagits bort. " : ""}Sätt upp tavlor på <a href="/hub">/hub</a>.
            </p>
        </div>
    );
}

/**
 * What the hub posts to its preview (/preview): the board as it is being edited, and
 * with ?sim=1 the board on the sales simulated in the hub
 */
export type PreviewMessage =
    | { type: "hub-preview"; board: BoardConfig }
    | { type: "hub-preview-sim"; data: Data }
    /** Outlines the board's `text` (a key of its texts) on the preview, or nothing */
    | { type: "hub-highlight"; text: string | null };

/** The preview's answer to a highlight: whether that text is on the screen right now */
export type HighlightFound = { type: "hub-highlight-found"; text: string; found: boolean };

/**
 * /preview, inside the hub: the board the hub posts, unsaved, on real sales (worked out
 * by the server for its products) or, with `sim`, on the sales simulated in the hub
 */
export function PreviewLeaderboard({ mode, sim, range }: { mode: Mode; sim: boolean; range: Range | null }) {
    const { draft, simulated } = usePreviewDraft();
    const highlight = useHighlight();
    const real = usePreviewData(sim ? null : draft, range);
    const data = sim ? simulated && draft && { ...simulated, board: boardView(draft) } : real;
    // A new set of products is a new board: start over rather than celebrating its sales
    const key = !draft ? "preview" : `${sim ? "sim" : "real"}|${dataKey(draft)}`;
    // Until the hub has sent the board, its theme isn't known: show nothing rather than
    // flashing the default theme. While the numbers load, the draft's theme is used.
    if (!draft) return null;
    return (
        <>
            {highlight}
            <Screen key={key} data={data} mode={mode} label="Förhandsvisning" themeId={draft.theme} />
        </>
    );
}

/** What the server works the numbers out from: the sales the board counts, and its rank */
const dataKey = (b: BoardConfig) => `${salesKey(b)}|${b.rankBy}`;

/** `themeId` is the theme to show before `data` has arrived */
function Screen({ data, mode, label, themeId }: { data: Data | null; mode: Mode; label: string; themeId?: string }) {
    const celebrating = useCelebration(data?.updatedAt ? data.recent : undefined);
    const ref = useRef<HTMLDivElement>(null);
    const theme = themeById(data?.board.theme ?? themeId);
    useFitToScreen(ref, [data, mode, theme]);
    useBoardLook(data, theme.id);

    return (
        <MeasureContext value={{ rankBy: data?.board.rankBy ?? "amount", show: data?.board.show ?? "both" }}>
            <TextsContext value={data?.board.texts ?? DEFAULT_TEXTS}>
                <MotionConfig reducedMotion="user">
                    {/* Other themes load on first use */}
                    <Suspense>
                        <theme.Screen data={data} mode={mode} label={label} celebrating={celebrating} rootRef={ref} />
                    </Suspense>
                </MotionConfig>
            </TextsContext>
        </MeasureContext>
    );
}

/** The tab title and <html data-board-theme>, for page-wide things such as the background */
function useBoardLook(data: Data | null, theme: string) {
    const title = data?.board.title;
    useEffect(() => {
        if (title) document.title = title;
    }, [title]);
    useEffect(() => {
        document.documentElement.dataset.boardTheme = theme;
    }, [theme]);
}

/**
 * Outlines the text the hub is editing, wherever the board shows it (elements with that
 * key in data-text), and tells the hub whether it is on the screen at all. Checked again
 * as the board changes, e.g. when a sale brings up the banner.
 */
function useHighlight() {
    const [text, setText] = useState<string | null>(null);
    useEffect(() => {
        const onMessage = (e: MessageEvent<PreviewMessage>) => {
            if (e.origin === location.origin && e.data?.type === "hub-highlight") setText(e.data.text);
        };
        addEventListener("message", onMessage);
        return () => removeEventListener("message", onMessage);
    }, []);

    useEffect(() => {
        if (!text) return;
        let last: boolean | null = null;
        const check = () => {
            const found = document.querySelector(`[data-text~="${CSS.escape(text)}"]`) !== null;
            if (found === last) return;
            last = found;
            parent.postMessage({ type: "hub-highlight-found", text, found } satisfies HighlightFound, location.origin);
        };
        check();
        const observer = new MutationObserver(check);
        observer.observe(document.body, { childList: true, subtree: true });
        return () => observer.disconnect();
    }, [text]);

    return text && <style>{`[data-text~="${CSS.escape(text)}"] { outline: 6px solid #3b82f6 !important; outline-offset: 8px; border-radius: 4px; animation: hub-highlight 1.6s ease-in-out infinite; } @keyframes hub-highlight { 50% { outline-color: #3b82f680; } }`}</style>;
}

/** The board the hub posts while it is being edited, and the board on its simulated sales */
function usePreviewDraft(): { draft: BoardConfig | null; simulated: Data | null } {
    const [draft, setDraft] = useState<BoardConfig | null>(null);
    const [simulated, setSimulated] = useState<Data | null>(null);
    useEffect(() => {
        const onMessage = (e: MessageEvent<PreviewMessage>) => {
            if (e.origin !== location.origin) return;
            if (e.data?.type === "hub-preview") setDraft(e.data.board);
            if (e.data?.type === "hub-preview-sim") setSimulated(e.data.data);
        };
        addEventListener("message", onMessage);
        // Tells the hub the preview is ready for the draft
        parent.postMessage({ type: "hub-preview-ready" }, location.origin);
        return () => removeEventListener("message", onMessage);
    }, []);
    return { draft, simulated };
}

const PREVIEW_REFRESH_MS = 15_000;

/**
 * The server's leaderboard for `draft`'s products, refetched when they change (after a
 * pause in typing, e.g. in the prefixes) and every 15 s. Texts and theme changes are
 * applied at once, without asking the server.
 */
function usePreviewData(draft: BoardConfig | null, range: Range | null): Data | null {
    const { data } = usePosted<Data>(
        draft && `/api/hub/preview${range ? `?${range.query}` : ""}`,
        () => draft,
        draft ? dataKey(draft) : "",
        { refreshMs: PREVIEW_REFRESH_MS, debounceMs: 400 },
    );
    return data && draft ? { ...data, board: boardView(draft) } : null;
}
