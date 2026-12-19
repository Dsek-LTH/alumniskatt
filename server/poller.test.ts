import { expect, test } from "bun:test";
import { stripName } from "./names.ts";
import { extractRows, groupsOf, soldGroups, startPoller } from "./poller.ts";
import { DEFAULT_TEXTS } from "./presets.ts";
import { createStore } from "./store.ts";
import type { ZettleClient, ZettlePurchase } from "./zettle.ts";

const PRODUCT = "alumniskatt-uuid";
const BOARD = { productUuids: [PRODUCT], groupBy: "variant" as const };

const purchase = (uuid: string, products: ZettlePurchase["products"]): ZettlePurchase => ({
    purchaseUUID1: uuid,
    timestamp: "2026-10-24T19:00:00.000+0000",
    amount: 0,
    products,
});

test("keeps only the board's products and normalises the purchaser", () => {
    const rows = extractRows(
        [
            purchase("p1", [
                { productUuid: "beer", quantity: "1", unitPrice: 3000 },
                { productUuid: PRODUCT, variantUuid: "v-sexet", variantName: "Sexet", quantity: "2", unitPrice: 1500, comment: "  Kalle  Anka ", id: "1" },
            ]),
        ],
        BOARD,
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ amount: 3000, quantity: 2, groupName: "Sexet", purchaserRaw: "Kalle  Anka", purchaserKey: "kalle anka" });
});

test("discounts are deducted", () => {
    const rows = extractRows(
        [purchase("p1", [{ productUuid: PRODUCT, quantity: "1", unitPrice: 1500, discountValue: 500 }])],
        BOARD,
    );
    expect(rows.map((r) => r.amount)).toEqual([1000]);
});

test("rows without a comment get an empty purchaser", () => {
    const [row] = extractRows([purchase("p1", [{ productUuid: PRODUCT, quantity: "1", unitPrice: 1500 }])], BOARD);
    expect(row.purchaserKey).toBe("");
});

test("syncs requested during a sync are coalesced into one more", async () => {
    let fetches = 0;
    let release = () => {};
    const zettle = {
        product: async () => ({ variants: [] }),
        allPurchases: async () => {
            fetches++;
            await new Promise<void>((resolve) => (release = resolve));
            return [];
        },
    } as unknown as ZettleClient;
    const poller = startPoller(createStore({ board: () => ({ id: "test", title: "Test", theme: "dsek", texts: DEFAULT_TEXTS, rankBy: "amount", show: "both" }) }), zettle, { board: BOARD, eventStart: () => "2026-10-24", intervalS: 3600 });
    clearInterval(poller.timer);

    // The first sync is running; three webhook calls arrive meanwhile
    await Bun.sleep(0);
    poller.syncNow();
    poller.syncNow();
    const done = poller.syncNow();
    release();
    await Bun.sleep(0);
    release();
    await done;
    expect(fetches).toBe(2);
});

test("a board grouped by product ranks the products, under their names", () => {
    const rows = extractRows(
        [
            purchase("p1", [
                { productUuid: "mojito", name: "Mojito", variantUuid: "m-default", variantName: "", quantity: "1", unitPrice: 8000 },
                { productUuid: "negroni", name: "Negroni", variantUuid: "n-big", variantName: "Stor", quantity: "1", unitPrice: 9000 },
                { productUuid: "beer", name: "Öl", quantity: "1", unitPrice: 3000 },
            ]),
        ],
        { productUuids: ["mojito", "negroni"], groupBy: "product" },
    );
    expect(rows.map((r) => [r.groupUuid, r.groupName, r.amount])).toEqual([
        ["mojito", "Mojito", 8000],
        ["negroni", "Negroni", 9000],
    ]);
});

test("variants without a name are listed under their product's name", () => {
    const products = [
        { uuid: "mojito", name: "Mojito", variants: [{ uuid: "m1", name: "" }] },
        { uuid: "skatt", name: "Alumniskatt", variants: [{ uuid: "s1", name: "Sexet" }] },
    ];
    expect(groupsOf(products, "variant")).toEqual([
        { uuid: "m1", name: "Mojito", image: undefined },
        { uuid: "s1", name: "Sexet", image: undefined },
    ]);
    expect(groupsOf(products, "product")).toEqual([
        { uuid: "mojito", name: "Mojito", image: undefined },
        { uuid: "skatt", name: "Alumniskatt", image: undefined },
    ]);
});

test("prefixes are removed from the start of names, the longest first", () => {
    const prefixes = ["s0 -", "s0 - Drink -"];
    expect(stripName("s0 - Drink - Dr. No (ALKFRI)", prefixes)).toBe("Dr. No (ALKFRI)");
    expect(stripName("S0 - Drinkmix (10kr)", prefixes)).toBe("Drinkmix (10kr)");
    expect(stripName("Sexet", prefixes)).toBe("Sexet");
    // A name that is nothing but the prefix keeps it
    expect(stripName("s0 -", prefixes)).toBe("s0 -");
});

test("products bring their Zettle picture; variants only their own", () => {
    const products = [
        {
            uuid: "mojito",
            name: "Mojito",
            presentation: { imageUrl: "https://image.izettle.com/product/m.jpeg" },
            variants: [{ uuid: "m1", name: "Stor" }],
        },
        { uuid: "negroni", name: "Negroni", imageLookupKeys: ["n.jpeg"], variants: [] },
    ];
    expect(groupsOf(products, "product").map((g) => g.image)).toEqual([
        "https://image.izettle.com/product/m.jpeg",
        "https://image.izettle.com/productimage/L/n.jpeg",
    ]);
    expect(groupsOf(products, "variant")).toEqual([{ uuid: "m1", name: "Stor", image: undefined }]);
});

test("a board on every product counts all of them, and lists only what sold", () => {
    const rows = extractRows(
        [purchase("p1", [{ productUuid: "beer", name: "Öl", variantUuid: "v-beer", quantity: "1", unitPrice: 3000 }])],
        { productUuids: [], allProducts: true, groupBy: "product" },
    );
    expect(rows.map((r) => [r.groupUuid, r.groupName])).toEqual([["beer", "Öl"]]);
    const groups = [{ uuid: "beer", name: "Öl" }, { uuid: "wine", name: "Vin" }];
    expect(soldGroups(groups, rows, true).map((g) => g.name)).toEqual(["Öl"]);
    expect(soldGroups(groups, rows, false)).toHaveLength(2);
});
