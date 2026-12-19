import { join } from "node:path";
import { createBoards } from "./boards.ts";
import { config } from "./config.ts";
import { createFeeds, rangeFromUrl } from "./feeds.ts";
import { boardView } from "./presets.ts";
import { hubRoutes } from "./hub.ts";
import { HttpError, startServer } from "./server.ts";
import { createSimulation, DEMO_BOARD, demoRoutes, simulateActivity } from "./simulation.ts";
import { zettleWebhook } from "./webhook.ts";
import { ZettleClient } from "./zettle.ts";

const zettle = new ZettleClient(config.zettleClientId, config.zettleApiKey);

// The boards are set up in the hub (/hub). The first time there are none.
const boards = createBoards(join(config.dataDir, "boards.json"));

// A store and poller per board and period in use: the event window, or ?from=…&to=…
const feeds = createFeeds(zettle, {
    pollIntervalS: config.pollIntervalS,
    eventStart: config.eventStart,
    eventEnd: config.eventEnd,
    activeId: () => boards.state().active,
});
// The board on / syncs from the start, not just once a screen asks
const first = boards.active();
if (first) feeds.get(first, null);

// /demo shows the board on simulated donations, for checking how it looks on the
// real screens with activity going on. It has its own store, apart from Zettle's,
// with the active board's title and texts.
const demo = createSimulation(() => {
    const active = boards.active();
    return active ? boardView(active) : DEMO_BOARD;
});
simulateActivity(demo);

const server = startServer({
    port: config.port,
    pollIntervalS: config.pollIntervalS,
    // ?board=cocktails picks a board, otherwise the active one
    storeFor: (req) => {
        const id = new URL(req.url).searchParams.get("board");
        const board = id ? boards.get(id) : boards.active();
        if (!board) throw new HttpError(404, id ? `No board "${id}"` : "No board yet: set one up at /hub");
        return feeds.get(board, rangeFromUrl(req.url));
    },
    healthStore: () => {
        const active = boards.active();
        return active ? feeds.get(active, null) : null;
    },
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

const showing = first ? `showing "${first.title}"` : "no boards yet, set one up at /hub";
console.log(`Listening on ${server.url}, ${showing} (event window from ${config.eventStart()})`);
