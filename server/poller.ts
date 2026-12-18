import { stripName } from "./names.ts";
import type { Group, Row, Store } from "./store.ts";
import type { BoardConfig } from "./types.ts";
import { imageOf, type ZettleClient, type ZettleLibraryProduct, type ZettlePurchase } from "./zettle.ts";

/** The part of a board the poller needs: which products count and what is ranked */
export type Tracked = Pick<BoardConfig, "productUuids" | "groupBy"> & Partial<Pick<BoardConfig, "stripPrefixes">>;

export { stripName };

/** "  Lu7015GE-s " → "lu7015ge-s" */
export function purchaserKey(comment: string): string {
    return comment.trim().replace(/\s+/g, " ").toLowerCase();
}

export function extractRows(purchases: ZettlePurchase[], tracked: Tracked): Row[] {
    const wanted = new Set(tracked.productUuids);
    const byProduct = tracked.groupBy === "product";
    const rows: Row[] = [];
    for (const p of purchases) {
        for (const product of p.products) {
            if (!product.productUuid || !wanted.has(product.productUuid)) continue;
            const comment = (product.comment ?? "").trim();
            rows.push({
                timestamp: p.timestamp,
                groupUuid: byProduct ? product.productUuid : (product.variantUuid ?? ""),
                // A product without variants has one unnamed variant: use the product's name
                groupName: byProduct
                    ? product.name || "Okänd produkt"
                    : product.variantName || product.name || "Okänt utskott",
                purchaserRaw: comment,
                purchaserKey: purchaserKey(comment),
                amount: Math.round(Number(product.quantity) * product.unitPrice) - (product.discountValue ?? 0),
            });
        }
    }
    return rows;
}

/** Everything the board lists, even at 0 kr: the products' variants, or the products */
export function groupsOf(products: ZettleLibraryProduct[], groupBy: Tracked["groupBy"]): Group[] {
    if (groupBy === "product") return products.map((p) => ({ uuid: p.uuid, name: p.name, image: imageOf(p) }));
    // Variants only get their own picture: the product's would be the same on every row
    return products.flatMap((p) => p.variants.map((v) => ({ uuid: v.uuid, name: v.name || p.name, image: imageOf(v) })));
}

/**
 * Refetches the whole event window every run and replaces the snapshot. One evening is
 * a handful of pages at most, and refetching makes later edits show up.
 */
export async function syncOnce(
    store: Store,
    zettle: ZettleClient,
    opts: { board: Tracked; eventStart: string; eventEnd?: string },
): Promise<number> {
    const { productUuids } = opts.board;
    const products = await Promise.all(
        // The requested uuid, in case the response leaves it out
        productUuids.map(async (uuid) => ({ ...(await zettle.product(uuid)), uuid })),
    );
    // A board without products yet has nothing to fetch
    const purchases = productUuids.length > 0 ? await zettle.allPurchases(opts.eventStart, opts.eventEnd) : [];
    const clean = (name: string) => stripName(name, opts.board.stripPrefixes);
    const rows = extractRows(purchases, opts.board).map((r) => ({ ...r, groupName: clean(r.groupName) }));
    const groups = groupsOf(products, opts.board.groupBy).map((g) => ({ ...g, name: clean(g.name) }));
    store.replace(groups, rows);
    return rows.length;
}

/**
 * Syncs every `intervalS` seconds. `syncNow` syncs at once, e.g. when Zettle's webhook
 * reports a purchase. Calls during a sync are coalesced into one more sync after it,
 * so a burst of purchases costs at most two fetches and none is missed.
 */
export function startPoller(
    store: Store,
    zettle: ZettleClient,
    opts: { board: Tracked; eventStart: () => string; eventEnd?: string; intervalS: number; label?: string },
) {
    const tag = opts.label ? `[poller ${opts.label}]` : "[poller]";
    const run = async () => {
        try {
            const count = await syncOnce(store, zettle, { ...opts, eventStart: opts.eventStart() });
            console.log(`${tag} ${new Date().toISOString()} synced ${count} row(s)`);
        } catch (e) {
            const message = e instanceof Error ? e.message : String(e);
            console.error(`${tag} ${message}`);
            store.markError(message);
        }
    };

    let running: Promise<void> | null = null;
    let again = false;
    const syncNow = (): Promise<void> => {
        if (running) {
            again = true;
            return running;
        }
        running = (async () => {
            do {
                again = false;
                await run();
            } while (again);
            running = null;
        })();
        return running;
    };

    syncNow();
    const timer = setInterval(syncNow, opts.intervalS * 1000);
    return { syncNow, timer };
}
