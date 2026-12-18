import { lazy, Suspense, useEffect, useState } from "react";
import { Leaderboard, PreviewLeaderboard, type Mode, type Range } from "./components/Leaderboard.tsx";
import { useNow } from "./lib/hooks.ts";

// Only loaded on /dev and /hub, so the TV page never downloads them
const DevPanel = lazy(() => import("./dev/DevPanel.tsx"));
const Hub = lazy(() => import("./hub/Hub.tsx"));

export function App() {
    const segments = location.pathname.split("/").filter(Boolean);
    const tool = segments[0] === "dev" ? <DevPanel /> : segments[0] === "hub" ? <Hub /> : null;
    if (tool) return <Suspense>{tool}</Suspense>;

    // /demo/<view> shows simulated donations, /b/<board>/<view> a board other than the
    // active one, and /preview/<view> the board being edited in the hub
    const demo = segments[0] === "demo";
    const preview = segments[0] === "preview";
    const board = segments[0] === "b" ? (segments[1] ?? null) : null;
    const view = segments.slice(demo || preview ? 1 : board ? 2 : 0)[0] ?? "";
    return <Board view={view} demo={demo} board={board} preview={preview} />;
}

function Board({ view, demo, board, preview }: { view: string; demo: boolean; board: string | null; preview: boolean }) {
    // /committees and /donors show a single board, /rotate switches between them
    // every ?interval=20 seconds, anything else shows both.
    // Under /demo the same views show simulated donations instead of Zettle's, and
    // under /b/<board> they show that board instead of the one picked in the hub.
    // ?refresh=1 polls every second, which the dev panel's preview uses.
    // ?theme=light or ?theme=dark picks a theme; by default it is dark in the evening.
    // ?from=2026-11-14&to=2026-11-15 shows that date range (both days included) instead
    // of the configured event window; without ?to it runs until now.
    const params = new URLSearchParams(location.search);
    const range = rangeOf(params);
    const refreshS = Number(params.get("refresh")) || 15;
    const intervalS = Number(params.get("interval")) || 20;
    useTheme(params.get("theme"));

    const fixed: Mode = view === "committees" || view === "donors" ? view : "both";
    const mode = useRotatingMode(view === "rotate", intervalS * 1000) ?? fixed;

    // The hub's preview takes ?sim=1 for the sales simulated in the hub
    if (preview) return <PreviewLeaderboard mode={mode} sim={params.get("sim") === "1"} range={range} />;
    return <Leaderboard mode={mode} demo={demo} refreshMs={refreshS * 1000} range={range} board={board} />;
}

/** The ?from and ?to params, passed on to the API as they are, or null */
function rangeOf(params: URLSearchParams): Range | null {
    const from = params.get("from");
    const to = params.get("to");
    if (!from && !to) return null;
    const query = new URLSearchParams();
    if (from) query.set("from", from);
    if (to) query.set("to", to);
    return { query: query.toString(), label: to && to !== from ? `${from ?? ""}–${to}` : (from ?? to)! };
}

/** Alternates between the two boards while `enabled`, otherwise null */
function useRotatingMode(enabled: boolean, intervalMs: number): Mode | null {
    const [mode, setMode] = useState<Mode>("committees");
    useEffect(() => {
        if (!enabled) return;
        const timer = setInterval(() => setMode((m) => (m === "committees" ? "donors" : "committees")), intervalMs);
        return () => clearInterval(timer);
    }, [enabled, intervalMs]);
    return enabled ? mode : null;
}

// The pub is dark in the evening, when a bright screen would dazzle
const DARK_FROM_HOUR = 18;
const DARK_UNTIL_HOUR = 6;

/** Sets data-theme on <html>: "light", "dark", or by the time of day */
function useTheme(choice: string | null) {
    const hour = new Date(useNow(60_000)).getHours();
    const theme =
        choice === "light" || choice === "dark"
            ? choice
            : hour >= DARK_FROM_HOUR || hour < DARK_UNTIL_HOUR
              ? "dark"
              : "light";
    useEffect(() => {
        document.documentElement.dataset.theme = theme;
    }, [theme]);
}
