// The hub's API (/hub): set up boards and pick the one the screens show. There is no
// login; anyone who can reach the server can change the boards.

import { parseBoard, type Boards } from "./boards.ts";
import { boardView, rangeFromUrl, type Feeds } from "./feeds.ts";
import { bySwedishName } from "./store.ts";
import { errorResponse, HttpError } from "./server.ts";
import type { BoardConfig, HubProduct } from "./types.ts";
import { imageOf, type ZettleClient } from "./zettle.ts";

// How long a change waits for the board's first sync before the screens switch to it
const WARM_UP_MS = 10_000;

const lastSegment = (req: Request) => decodeURIComponent(new URL(req.url).pathname.split("/").at(-1) ?? "");

const json = (handle: (req: Request) => Promise<unknown> | unknown) => async (req: Request) => {
    try {
        return Response.json(await handle(req));
    } catch (e) {
        return errorResponse(e);
    }
};

async function body(req: Request): Promise<unknown> {
    try {
        return await req.json();
    } catch {
        throw new HttpError(400, "Expected JSON");
    }
}

export function hubRoutes({ boards, feeds, zettle }: { boards: Boards; feeds: Feeds; zettle: ZettleClient }) {
    /** Starts syncing `board`'s event window and waits for the first sync, so screens never switch to an empty board */
    const warmUp = (board: BoardConfig) => feeds.get(board, null).whenReady(WARM_UP_MS);

    return {
        "/api/hub": { GET: json(() => boards.state()) },

        "/api/hub/products": {
            GET: json(async (): Promise<HubProduct[]> => {
                const products = await zettle.products();
                return products
                    .map((p) => ({ uuid: p.uuid, name: p.name, variants: p.variants.map((v) => v.name).filter(Boolean), image: imageOf(p) }))
                    .sort(bySwedishName);
            }),
        },

        // The board as it is being edited, before it is saved: the hub's preview shows it
        // on real sales. Each set of products gets a feed of its own, and only the latest
        // one is kept, so typing in the hub doesn't pile up pollers. Board ids never contain
        // "~", so a preview can't clash with a real board.
        "/api/hub/preview": {
            POST: json(async (req) => {
                const input = (await body(req)) as Record<string, unknown>;
                // A half-filled form still previews: the id and title don't matter here
                const draft = parseBoard({ ...input, id: "preview", title: String(input.title ?? "").trim() || "…" });
                const data = [draft.productUuids, draft.groupBy, draft.stripPrefixes, draft.logos];
                const id = `~preview-${Bun.hash(JSON.stringify(data)).toString(36)}`;
                feeds.dropWhere((other) => other.startsWith("~preview-") && other !== id);
                const store = feeds.get({ ...draft, id }, rangeFromUrl(req.url));
                await store.whenReady(WARM_UP_MS);
                return { ...store.leaderboard(), board: boardView({ ...draft, id: String(input.id ?? "preview") }) };
            }),
        },

        "/api/hub/boards/:id": {
            PUT: json(async (req) => {
                const board = parseBoard(await body(req));
                if (board.id !== lastSegment(req)) throw new HttpError(400, "A board's id can't be changed");
                // Old feeds have the old products and texts; the active one starts over at once
                feeds.dropBoard(board.id);
                if (board.id === boards.state().active) await warmUp(board);
                return boards.save(board);
            }),
            DELETE: json((req) => {
                const id = lastSegment(req);
                const result = boards.remove(id);
                feeds.dropBoard(id);
                return result;
            }),
        },

        "/api/hub/active": {
            POST: json(async (req) => {
                const { id } = (await body(req)) as { id?: unknown };
                const board = typeof id === "string" ? boards.get(id) : undefined;
                if (!board) throw new HttpError(404, `No board "${String(id)}"`);
                await warmUp(board);
                return boards.activate(board.id);
            }),
        },
    };
}
