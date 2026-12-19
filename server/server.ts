import { leaderboardEvents } from "./events.ts";
import type { Store } from "./store.ts";

type Routes = Parameters<typeof Bun.serve>[0]["routes"];

// Built by `bun run build` (Vite). During development Vite serves the app itself.
const DIST = "web/dist";

// How long a request for a board that just started syncing waits for its first sync,
// so a screen switching boards doesn't flash up an empty one
const READY_MS = 10_000;

/** An error with the HTTP status to answer with */
export class HttpError extends Error {
    constructor(
        readonly status: number,
        message: string,
    ) {
        super(message);
    }
}

export function errorResponse(e: unknown): Response {
    const message = e instanceof Error ? e.message : String(e);
    return Response.json({ error: message }, { status: e instanceof HttpError ? e.status : 500 });
}

/** Serves the built web app for a client-side route, e.g. /committees. */
export async function servePage(): Promise<Response> {
    const index = Bun.file(`${DIST}/index.html`);
    if (!(await index.exists())) {
        return new Response("The web app is not built. Run `bun run build`, or use `bun run dev`.", { status: 503 });
    }
    return new Response(index);
}

type Opts = {
    port: number;
    pollIntervalS: number;
    /** The store a request asks for, by ?board, ?from and ?to. Throws an HttpError on bad input. */
    storeFor: (req: Request) => Store;
    /** The store /health reports on, or null before there is a board */
    healthStore: () => Store | null;
    /** Closes event streams when it calls back, e.g. when a board changes, so screens reconnect to the new one */
    closeStreams?: (close: () => void) => () => void;
    /** The demo server passes extra routes for its control panel, the real one the hub's */
    extraRoutes?: Routes;
};

/** The leaderboard API and the built web app */
export function startServer(opts: Opts) {
    const withStore = (handle: (store: Store) => Response) => async (req: Request) => {
        try {
            const store = opts.storeFor(req);
            await store.whenReady(READY_MS);
            return handle(store);
        } catch (e) {
            return errorResponse(e);
        }
    };

    return Bun.serve({
        port: opts.port,
        routes: {
            // One page, several views: the app picks its mode from the path
            "/": servePage,
            "/committees": servePage,
            "/donors": servePage,
            // Switches between the two boards, for screens too small for both
            "/rotate": servePage,
            // A specific board rather than the active one, e.g. /b/cocktails/rotate
            "/b/:id": servePage,
            "/b/:id/:view": servePage,
            "/hub": servePage,
            // The hub's preview, showing a board before it is saved
            "/preview": servePage,
            "/preview/:view": servePage,
            "/api/leaderboard": withStore((s) => Response.json(s.leaderboard())),
            "/api/events": withStore((s) => leaderboardEvents(s, opts.closeStreams)),
            "/health": () => {
                const store = opts.healthStore();
                // Nothing to sync before the first board is made, so nothing can be stale
                if (!store) return Response.json({ healthy: true, updatedAt: null, lastError: null, board: null });
                const { updatedAt, lastError } = store.status();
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
