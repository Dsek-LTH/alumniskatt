// The wording a new board starts with, and the defaults for texts a saved board lacks.
// Shared with the web app, so it must not import anything Bun-specific.

import type { BoardConfig, BoardView, Texts } from "./types.ts";

export const DEFAULT_TEXTS: Texts = {
    totalLabel: "Sålt",
    countOne: "köp",
    countMany: "köp",
    groupHeading: "Topplistan",
    donorHeading: "Största köparna",
    groupEmpty: "Första köpet avgör",
    donorEmpty: "Säg ditt namn när du köper och hamna här",
    newItem: "Nytt köp!",
    donation: "köpte {mål} för {belopp}",
    favourite: "mest {mål}",
    tickerEmpty: "Ingen har köpt än – **bli först!**",
    steps: "Köp i baren\nSäg ditt namn till bartendern om du vill synas här",
};

/** A new board in the hub, before its products are picked */
export const NEW_BOARD: Omit<BoardConfig, "id"> = {
    title: "Ny tavla",
    productUuids: [],
    allProducts: false,
    groupBy: "product",
    stripPrefixes: [],
    theme: "dsek",
    rankBy: "amount",
    show: "both",
    texts: DEFAULT_TEXTS,
};

export const TEXT_KEYS = Object.keys(DEFAULT_TEXTS) as (keyof Texts)[];

/** What a board's address (/b/<id>) may be: lowercase letters, digits and dashes */
export const BOARD_ID = /^[a-z0-9][a-z0-9-]{0,39}$/;

/** What the screens are told about a board */
export const boardView = ({ id, title, theme, texts, rankBy, show }: BoardConfig): BoardView => ({ id, title, theme, texts, rankBy, show });

/**
 * The settings that decide which sales a board counts and what its rows are. Anything
 * that fetches sales for a board starts over when this changes; texts and theme don't.
 */
export const salesKey = (b: Pick<BoardConfig, "productUuids" | "allProducts" | "groupBy" | "stripPrefixes">) =>
    JSON.stringify([b.productUuids, b.allProducts, b.groupBy, b.stripPrefixes]);
