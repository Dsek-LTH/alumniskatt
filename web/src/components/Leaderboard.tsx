import { MotionConfig } from "motion/react";
import { Suspense, useEffect, useRef, useState } from "react";
import { ALUMNISKATT_TEXTS } from "../../../server/presets.ts";
import type { BoardConfig, BoardView, Leaderboard as Data } from "../../../server/types.ts";
import { useCelebration, useFitToScreen, useLeaderboard } from "../lib/hooks.ts";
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
    const data = useLeaderboard(`${api}/leaderboard${query}`, `${api}/events${query}`, refreshMs);

    // Starts over when the hub switches the screens to another board, so the new
    // board's donations aren't celebrated as if they had just come in
    return <Screen key={data?.board.id ?? ""} data={data} mode={mode} label={demo ? "Demo" : (range?.label ?? "Live")} />;
}

/**
 * What the hub posts to its preview (/preview): the board as it is being edited, and
 * with ?sim=1 the board on the sales simulated in the hub
 */
export type PreviewMessage = { type: "hub-preview"; board: BoardConfig } | { type: "hub-preview-sim"; data: Data };

/**
 * /preview, inside the hub: the board the hub posts, unsaved, on real sales (worked out
 * by the server for its products) or, with `sim`, on the sales simulated in the hub
 */
export function PreviewLeaderboard({ mode, sim, range }: { mode: Mode; sim: boolean; range: Range | null }) {
    const { draft, simulated } = usePreviewDraft();
    const real = usePreviewData(sim ? null : draft, range);
    const data = sim ? simulated && draft && { ...simulated, board: view(draft) } : real;
    // A new set of products is a new board: start over rather than celebrating its sales
    const key = !draft ? "preview" : `${sim ? "sim" : "real"}|${dataKey(draft)}`;
    // Until the hub has sent the board, its theme isn't known: show nothing rather than
    // flashing the default theme. While the numbers load, the draft's theme is used.
    if (!draft) return null;
    return <Screen key={key} data={data} mode={mode} label="Förhandsvisning" themeId={draft.theme} />;
}

const view = ({ id, title, showDonors, theme, texts }: BoardConfig): BoardView => ({ id, title, showDonors, theme, texts });
const dataKey = (b: BoardConfig) => JSON.stringify([b.productUuids, b.groupBy, b.stripPrefixes, b.logos]);

/** `themeId` is the theme to show before `data` has arrived */
function Screen({ data, mode: requested, label, themeId }: { data: Data | null; mode: Mode; label: string; themeId?: string }) {
    // A board without the donor board shows only the committees, whatever the view
    const mode = data && !data.board.showDonors ? "committees" : requested;
    const celebrating = useCelebration(data?.updatedAt ? data.recent : undefined);
    const ref = useRef<HTMLDivElement>(null);
    const theme = themeById(data?.board.theme ?? themeId);
    useFitToScreen(ref, [data, mode, theme]);
    useBoardLook(data, theme.id);

    return (
        <TextsContext value={data?.board.texts ?? ALUMNISKATT_TEXTS}>
            <MotionConfig reducedMotion="user">
                {/* Other themes load on first use */}
                <Suspense>
                    <theme.Screen data={data} mode={mode} label={label} celebrating={celebrating} rootRef={ref} />
                </Suspense>
            </MotionConfig>
        </TextsContext>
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
 * The server's leaderboard for `draft`'s products, refetched when they change and every
 * 15 s. Texts and theme changes are applied at once, without asking the server.
 */
function usePreviewData(draft: BoardConfig | null, range: Range | null): Data | null {
    const [data, setData] = useState<Data | null>(null);
    const key = draft && dataKey(draft);
    const latest = useRef(draft);
    latest.current = draft;
    const loaded = useRef(false);

    useEffect(() => {
        if (!key) return;
        let cancelled = false;
        const load = async () => {
            try {
                const res = await fetch(`/api/hub/preview${range ? `?${range.query}` : ""}`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify(latest.current),
                });
                if (res.ok && !cancelled) {
                    setData(await res.json());
                    loaded.current = true;
                }
            } catch (e) {
                console.error(e);
            }
        };
        // Waits for a pause in typing, e.g. in the prefixes, but not on the first load
        const first = setTimeout(load, loaded.current ? 400 : 0);
        const timer = setInterval(load, PREVIEW_REFRESH_MS);
        return () => {
            cancelled = true;
            clearTimeout(first);
            clearInterval(timer);
        };
    }, [key, range?.query]);

    return data && draft ? { ...data, board: view(draft) } : null;
}
