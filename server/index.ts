import { join } from "node:path";
import { createBoards } from "./boards.ts";
import { config } from "./config.ts";
import { boardView, createFeeds, rangeFromUrl } from "./feeds.ts";
import { hubRoutes } from "./hub.ts";
import { PRESETS } from "./presets.ts";
import { HttpError, startServer } from "./server.ts";
import { createSimulation, demoRoutes, simulateActivity } from "./simulation.ts";
import { zettleWebhook } from "./webhook.ts";
import { ZettleClient } from "./zettle.ts";

const zettle = new ZettleClient(config.zettleClientId, config.zettleApiKey);

// The first time, an alumniskatt board on the product from .env, and a cocktail board
// whose products are picked in the hub
const [alumniskatt, cocktails] = PRESETS.map((p) => p.preset);
const boards = createBoards(join(config.dataDir, "boards.json"), {
    active: "alumniskatt",
    boards: [
        { id: "alumniskatt", productUuids: config.productUuid ? [config.productUuid] : [], ...alumniskatt! },
        { id: "cocktails", productUuids: [], ...cocktails! },
    ],
});

// A store and poller per board and period in use: the event window, or ?from=…&to=…
const feeds = createFeeds(zettle, {
    pollIntervalS: config.pollIntervalS,
    eventStart: config.eventStart,
    eventEnd: config.eventEnd,
    activeId: () => boards.state().active,
});
// The board on / syncs from the start, not just once a screen asks
feeds.get(boards.active(), null);

// /demo shows the board on simulated donations, for checking how it looks on the
// real screens with activity going on. It has its own store, apart from Zettle's,
// with the active board's title and texts.
const demo = createSimulation(() => boardView(boards.active()));
simulateActivity(demo);

const server = startServer({
    port: config.port,
    pollIntervalS: config.pollIntervalS,
    // ?board=cocktails picks a board, otherwise the active one
    storeFor: (req) => {
        const id = new URL(req.url).searchParams.get("board");
        const board = id ? boards.get(id) : boards.active();
        if (!board) throw new HttpError(404, `No board "${id}"`);
        return feeds.get(board, rangeFromUrl(req.url));
    },
    healthStore: () => feeds.get(boards.active(), null),
    // Every change in the hub ends the screens' event streams, so they reconnect to the new boards
    closeStreams: (close) => boards.subscribe(close),
    extraRoutes: {
        ...demoRoutes(demo),
        ...hubRoutes({ boards, feeds, zettle }),
        // Zettle calls this on every purchase (see scripts/webhook.ts), so the board syncs at once
        "/api/zettle/webhook": {
            POST: zettleWebhook({
                signingKey: config.zettleWebhookSigningKey,
                tracks: (uuid) => feeds.tracks(uuid),
                onPurchase: () => feeds.syncLive(),
            }),
        },
    },
});

console.log(`alumniskatt listening on ${server.url}, showing "${boards.active().title}" (event window from ${config.eventStart()})`);
