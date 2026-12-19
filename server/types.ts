// Shared by the server and the web app (web/), so it must not import anything Bun-specific.

/**
 * What a board counts: kronor (`total`, in öre) or items sold (`quantity`, so a purchase
 * of two drinks counts 2). `score` is the one the board ranks by, so the screens can rank,
 * draw bars and celebrate without knowing which it is.
 */
export type Measure = "amount" | "quantity";
export type Measured = { total: number; quantity: number; score: number };

export type Committee = Measured & { name: string; logo: string; donations: number };

export type Donor = Measured & {
    name: string;
    donations: number;
    favourite: string;
    favouriteLogo: string;
};

/** One purchase, as shown when it comes in. `name` is empty if no name was given. */
export type Donation = {
    id: string;
    name: string;
    committee: string;
    logo: string;
    amount: number;
    quantity: number;
    timestamp: string;
};

/**
 * What the board ranks: the variants of its products (e.g. one committee per variant), or
 * the products themselves (e.g. one product per cocktail)
 */
export type GroupBy = "variant" | "product";

/** The wording on a board. `{belopp}` and `{mål}` are filled in; `**text**` is bold. */
export type Texts = {
    totalLabel: string;
    countOne: string;
    countMany: string;
    groupHeading: string;
    donorHeading: string;
    groupEmpty: string;
    donorEmpty: string;
    newItem: string;
    donation: string;
    favourite: string;
    tickerEmpty: string;
    /** The footer's numbered steps, one per line */
    steps: string;
};

/** A board as set up in the hub (/hub) */
export type BoardConfig = {
    /** Used in URLs (/b/<id>), fixed once the board is created */
    id: string;
    title: string;
    /** Zettle library products whose sales count, unless `allProducts` */
    productUuids: string[];
    /** Every product sold counts, whatever it is; `productUuids` is then not used */
    allProducts: boolean;
    groupBy: GroupBy;
    /** Removed from the start of the names, e.g. "s0 - Drink -" from "s0 - Drink - Mojito" */
    stripPrefixes: string[];
    /** A theme id from web/src/themes ("dsek" is the default look) */
    theme: string;
    /** What the board ranks by */
    rankBy: Measure;
    /** What the board shows: both (the one it ranks by first), or one of them */
    show: "both" | Measure;
    texts: Texts;
};

/** What the screens need to know about the board they show */
export type BoardView = Pick<BoardConfig, "id" | "title" | "theme" | "texts" | "rankBy" | "show">;

/** GET /api/leaderboard. Amounts are in öre. */
export type Leaderboard = {
    board: BoardView;
    updatedAt: string | null;
    lastError: string | null;
    total: number;
    quantity: number;
    score: number;
    donations: number;
    committees: Committee[];
    donors: Donor[];
    /** The latest donations, newest first */
    recent: Donation[];
};

/** One sale in the hub's sales list: a row of a purchase that the board counts */
export type Sale = { id: string; timestamp: string; name: string; row: string; quantity: number; amount: number };

/** POST /api/hub/sales: every sale a board counts in a period, newest first */
export type SalesList = {
    sales: Sale[];
    /** True if there were more than the list holds; the sums still count them all */
    truncated: boolean;
    count: number;
    quantity: number;
    total: number;
    updatedAt: string | null;
    lastError: string | null;
};

/** A made-up sale in the hub's preview: `row` is the row's name as the board shows it */
export type SimulatedSale = { row: string; name: string; amountKr: number; at: string };

/** GET /api/hub: every board, and the one shown on / */
/** `active` is the board on / and the screens, or null before the first board is made */
export type HubState = { active: string | null; boards: BoardConfig[] };

/** PUT, DELETE and POST under /api/hub. `saved` is false if the file could not be written. */
export type HubResult = HubState & { saved: boolean; error?: string };

/** GET /api/hub/products: the Zettle library */
export type HubProduct = { uuid: string; name: string; variants: string[]; image?: string };
