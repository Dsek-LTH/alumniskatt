import { stripName } from "./names.ts";
import type { Group, Row, Store } from "./store.ts";
import type { BoardConfig } from "./types.ts";
import { imageOf, type ZettleClient, type ZettleLibraryProduct, type ZettlePurchase } from "./zettle.ts";

/** The part of a board the poller needs: which products count and what is ranked */
export type Tracked = Pick<BoardConfig, "productUuids" | "groupBy"> & Partial<Pick<BoardConfig, "stripPrefixes" | "allProducts">>;

/** "  Lu7015GE-s " → "lu7015ge-s" */
export function purchaserKey(comment: string): string {
    return comment.trim().replace(/\s+/g, " ").toLowerCase();
}

export function extractRows(purchases: ZettlePurchase[], tracked: Tracked): Row[] {
    const wanted = new Set(tracked.productUuids);
    const counts = (uuid: string | undefined): uuid is string => !!uuid && (tracked.allProducts || wanted.has(uuid));
    const byProduct = tracked.groupBy === "product";
    const rows: Row[] = [];
    for (const p of purchases) {
        for (const product of p.products) {
            if (!counts(product.productUuid)) continue;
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
                quantity: Number(product.quantity) || 0,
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
 * The rows a board lists. A board on every product lists only what has sold, not the
 * whole library at 0 kr; one on picked products lists them all, even unsold.
 */
export function soldGroups(groups: Group[], rows: Row[], allProducts: boolean): Group[] {
    if (!allProducts) return groups;
    const sold = new Set(rows.map((r) => r.groupUuid));
    return groups.filter((g) => sold.has(g.uuid));
}

const LIBRARY_CACHE_MS = 5 * 60_000;
const libraries = new WeakMap<ZettleClient, { at: number; products: Promise<ZettleLibraryProduct[]> }>();

/** The whole Zettle library, for its names and pictures, fetched at most every 5 minutes */
export function library(zettle: ZettleClient): Promise<ZettleLibraryProduct[]> {
    const hit = libraries.get(zettle);
    if (hit && Date.now() - hit.at < LIBRARY_CACHE_MS) return hit.products;
    const products = zettle.products();
    products.catch(() => libraries.delete(zettle));
    libraries.set(zettle, { at: Date.now(), products });
    return products;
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
    const { productUuids, allProducts = false } = opts.board;
    const products = allProducts
        ? await library(zettle)
        : await Promise.all(
              // The requested uuid, in case the response leaves it out
              productUuids.map(async (uuid) => ({ ...(await zettle.product(uuid)), uuid })),
          );
    // A board without products yet has nothing to fetch
    const purchases = allProducts || productUuids.length > 0 ? await zettle.allPurchases(opts.eventStart, opts.eventEnd) : [];
    const clean = (name: string) => stripName(name, opts.board.stripPrefixes);
    const rows = extractRows(purchases, opts.board).map((r) => ({ ...r, groupName: clean(r.groupName) }));
    const groups = soldGroups(groupsOf(products, opts.board.groupBy), rows, allProducts).map((g) => ({ ...g, name: clean(g.name) }));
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
