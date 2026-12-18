// Starting points for new boards in the hub, and the defaults for texts a saved board
// lacks. Shared with the web app, so it must not import anything Bun-specific.

import type { BoardConfig, Texts } from "./types.ts";

export const ALUMNISKATT_TEXTS: Texts = {
    totalLabel: "Insamlat",
    countOne: "inbetalning",
    countMany: "inbetalningar",
    groupHeading: "Kvällens favorit",
    donorHeading: "Kvällens generösaste",
    groupEmpty: "Första alumniskatten avgör",
    donorEmpty: "Köp en alumniskatt och hamna här",
    newItem: "Ny alumniskatt!",
    donation: "gav {belopp} till {mål}",
    favourite: "mest till {mål}",
    tickerEmpty: "Ingen har donerat än – **bli först!**",
    steps: "Köp **alumniskatt** i baren\nVälj vilket utskott som får pengarna\nSäg ditt namn till bartendern",
};

export const COCKTAIL_TEXTS: Texts = {
    totalLabel: "Sålt",
    countOne: "cocktail",
    countMany: "cocktails",
    groupHeading: "Kvällens drink",
    donorHeading: "Kvällens törstigaste",
    groupEmpty: "Första cocktailen avgör",
    donorEmpty: "Säg ditt namn när du köper och hamna här",
    newItem: "Ny cocktail!",
    donation: "köpte {mål} för {belopp}",
    favourite: "mest {mål}",
    tickerEmpty: "Ingen har köpt än – **bli först!**",
    steps: "Köp en **cocktail** i baren\nVälj din favorit\nSäg ditt namn om du vill synas här",
};

export type Preset = Omit<BoardConfig, "id" | "productUuids">;

export const PRESETS: { label: string; preset: Preset }[] = [
    {
        label: "Alumniskatt",
        preset: { title: "Alumniskatt", groupBy: "variant", stripPrefixes: [], logos: true, showDonors: true, theme: "dsek", texts: ALUMNISKATT_TEXTS },
    },
    {
        label: "Cocktails",
        preset: { title: "Cocktails", groupBy: "product", stripPrefixes: ["s0 - Drink -", "s0 -"], logos: false, showDonors: true, theme: "dsek", texts: COCKTAIL_TEXTS },
    },
];

export const TEXT_KEYS = Object.keys(ALUMNISKATT_TEXTS) as (keyof Texts)[];
