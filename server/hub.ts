// The hub's API (/hub): set up boards and pick the one the screens show. There is no
// login; anyone who can reach the server can change the boards.

import { parseBoard, type Boards } from "./boards.ts";
import { rangeFromUrl, type Feeds } from "./feeds.ts";
import { stripName } from "./names.ts";
import { groupsOf, library, purchaserKey, soldGroups } from "./poller.ts";
import { boardView, salesKey } from "./presets.ts";
import { bySwedishName, computeLeaderboard, type Row } from "./store.ts";
import { errorResponse, HttpError } from "./server.ts";
import type { BoardConfig, HubProduct, Leaderboard, SimulatedSale } from "./types.ts";
import { imageOf, type ZettleClient } from "./zettle.ts";

// How long a change waits for the board's first sync before the screens switch to it
const WARM_UP_MS = 10_000;
const MAX_SIMULATED_SALES = 2000;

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
    /** The feed for the board in the request's body, as it is being edited (see /api/hub/preview) */
    async function draftFeed(req: Request) {
        const input = (await body(req)) as Record<string, unknown>;
        // A half-filled form still previews: the id and title don't matter here
        const draft = parseBoard({ ...input, id: "preview", title: String(input.title ?? "").trim() || "…" });
        // The rank is part of the feed's board view, so a change of it is a feed of its own
        const id = `~preview-${Bun.hash(salesKey(draft) + draft.rankBy).toString(36)}`;
        feeds.dropWhere((other) => other.startsWith("~preview-") && other !== id);
        const store = feeds.get({ ...draft, id }, rangeFromUrl(req.url));
        await store.whenReady(WARM_UP_MS);
        return { input, draft, store };
    }

    /** Starts syncing `board`'s event window and waits for the first sync, so screens never switch to an empty board */
    const warmUp = (board: BoardConfig) => feeds.get(board, null).whenReady(WARM_UP_MS);

    return {
        "/api/hub": { GET: json(() => boards.state()) },

        "/api/hub/products": {
            GET: json(async (): Promise<HubProduct[]> => {
                const products = await library(zettle);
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
                const { input, draft, store } = await draftFeed(req);
                return { ...store.leaderboard(), board: boardView({ ...draft, id: String(input.id ?? "preview") }) };
            }),
        },

        // Every sale the board as it is being edited counts, in the event window or
        // ?from=…&to=…, for the hub's sales list. From the same feeds as the preview.
        "/api/hub/sales": {
            POST: json(async (req) => (await draftFeed(req)).store.sales()),
        },

        // The board as it is being edited, on made-up sales from the hub: its own rows
        // (products or variants, with their names and pictures) and nothing from Zettle's
        // sales. The hub keeps the sales, so nothing is stored here.
        "/api/hub/simulate": {
            POST: json(async (req): Promise<Leaderboard> => {
                const input = (await body(req)) as { board?: Record<string, unknown>; sales?: unknown };
                const draft = parseBoard({ ...input.board, id: "preview", title: String(input.board?.title ?? "").trim() || "…" });
                const sales = parseSales(input.sales);
                const clean = (name: string) => stripName(name, draft.stripPrefixes);
                // From the library, which is cached, so clicking away in the hub doesn't ask Zettle every time
                const catalogue = await library(zettle);
                const products = draft.allProducts ? catalogue : catalogue.filter((p) => draft.productUuids.includes(p.uuid));
                const all = groupsOf(products, draft.groupBy).map((g) => ({ ...g, name: clean(g.name) }));
                // A row the hub names that the board doesn't have (e.g. sent by hand) still counts, under its own name
                const rows: Row[] = sales.map((s) => {
                    const group = all.find((g) => g.name.toLowerCase() === s.row.toLowerCase());
                    return {
                        timestamp: s.at,
                        groupUuid: group?.uuid ?? `simulated:${s.row}`,
                        groupName: group?.name ?? s.row,
                        purchaserRaw: s.name.trim(),
                        purchaserKey: purchaserKey(s.name),
                        amount: Math.round(s.amountKr * 100),
                        quantity: 1,
                    };
                });
                return {
                    board: boardView({ ...draft, id: String(input.board?.id ?? "preview") }),
                    updatedAt: new Date().toISOString(),
                    lastError: null,
                    ...computeLeaderboard(soldGroups(all, rows, draft.allProducts), rows, draft.rankBy),
                };
            }),
        },

        "/api/hub/boards/:id": {
            PUT: json(async (req) => {
                const board = parseBoard(await body(req));
                // A different id in the body renames the board: its address moves to /b/<new id>
                const previousId = lastSegment(req);
                // Old feeds have the old products and texts; the active one starts over at once
                feeds.dropBoard(previousId);
                feeds.dropBoard(board.id);
                const result = boards.save(board, previousId);
                if (board.id === result.active) await warmUp(board);
                return result;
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

function parseSales(input: unknown): SimulatedSale[] {
    if (!Array.isArray(input) || input.length > MAX_SIMULATED_SALES) {
        throw new HttpError(400, `sales must be a list of at most ${MAX_SIMULATED_SALES} sales`);
    }
    return input.map((s: Partial<SimulatedSale>) => {
        const amountKr = Number(s?.amountKr);
        if (typeof s?.row !== "string" || !s.row.trim() || !(amountKr > 0) || amountKr > 100_000) {
            throw new HttpError(400, "Each sale needs a row and an amount above 0 kr");
        }
        const at = typeof s.at === "string" && !Number.isNaN(Date.parse(s.at)) ? new Date(s.at).toISOString() : new Date().toISOString();
        return { row: s.row.trim(), name: typeof s.name === "string" ? s.name.slice(0, 80) : "", amountKr, at };
    });
}
