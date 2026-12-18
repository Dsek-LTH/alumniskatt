import { leaderboardEvents } from "./events.ts";
import { rangeFromUrl, type RangeBoards } from "./ranges.ts";
import type { Store } from "./store.ts";

type Routes = Parameters<typeof Bun.serve>[0]["routes"];

// Built by `bun run build` (Vite). During development Vite serves the app itself.
const DIST = "web/dist";

/** Serves the built web app for a client-side route, e.g. /committees. */
export async function servePage(): Promise<Response> {
    const index = Bun.file(`${DIST}/index.html`);
    if (!(await index.exists())) {
        return new Response("The web app is not built. Run `bun run build`, or use `bun run dev`.", { status: 503 });
    }
    return new Response(index);
}

/** The leaderboard API and the built web app. The demo server passes extra routes for its control panel. */
export function startServer(store: Store, opts: { port: number; pollIntervalS: number; ranges?: RangeBoards; extraRoutes?: Routes }) {
    // ?from=…&to=… picks a date range instead of the configured event window
    const withStore = (handle: (store: Store) => Response) => (req: Request) => {
        let range;
        try {
            range = rangeFromUrl(req.url);
            return handle(range && opts.ranges ? opts.ranges.get(range) : store);
        } catch (e) {
            return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: range ? 503 : 400 });
        }
    };

    return Bun.serve({
        port: opts.port,
        routes: {
            // One page, three views: the app picks its mode from the path
            "/": servePage,
            "/committees": servePage,
            "/donors": servePage,
            // Switches between the two boards, for screens too small for both
            "/rotate": servePage,
            "/api/leaderboard": withStore((s) => Response.json(s.leaderboard())),
            "/api/events": withStore((s) => leaderboardEvents(s)),
            "/health": () => {
                const { updatedAt, lastError } = store.leaderboard();
                const ageS = updatedAt ? (Date.now() - Date.parse(updatedAt)) / 1000 : Infinity;
                const healthy = ageS < opts.pollIntervalS * 3;
                return Response.json({ healthy, updatedAt, lastError }, { status: healthy ? 200 : 503 });
            },
            ...opts.extraRoutes,
        },
        fetch: staticFile,
    });
}

// Bundles and logos from the build. Only paths with a file extension
// and without "..", so nothing outside web/dist can be requested.
async function staticFile(req: Request): Promise<Response> {
    const path = decodeURIComponent(new URL(req.url).pathname);
    if (!path.includes("..") && /\.[a-z0-9]+$/i.test(path)) {
        const file = Bun.file(`${DIST}${path}`);
        if (await file.exists()) return new Response(file);
    }
    return new Response("Not found", { status: 404 });
}
