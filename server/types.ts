// Shared by the server and the web app (web/), so it must not import anything Bun-specific.

export type Committee = { name: string; logo: string; total: number; donations: number };

export type Donor = {
    name: string;
    total: number;
    donations: number;
    favourite: string;
    favouriteLogo: string;
};

/** One alumniskatt, as shown when it comes in. `name` is empty if no name was given. */
export type Donation = {
    id: string;
    name: string;
    committee: string;
    logo: string;
    amount: number;
    timestamp: string;
};

/**
 * What the board ranks: the variants of its products (committees on the alumniskatt), or
 * the products themselves (one product per cocktail)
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
    /** Zettle library products whose sales count */
    productUuids: string[];
    groupBy: GroupBy;
    /** Removed from the start of the names, e.g. "s0 - Drink -" from "s0 - Drink - Mojito" */
    stripPrefixes: string[];
    /** Show committee logos; without them each row gets its initials */
    logos: boolean;
    showDonors: boolean;
    /** A theme id from web/src/themes ("dsek" is the default look) */
    theme: string;
    texts: Texts;
};

/** What the screens need to know about the board they show */
export type BoardView = Pick<BoardConfig, "id" | "title" | "showDonors" | "theme" | "texts">;

/** GET /api/leaderboard. Amounts are in öre. */
export type Leaderboard = {
    board: BoardView;
    updatedAt: string | null;
    lastError: string | null;
    total: number;
    donations: number;
    committees: Committee[];
    donors: Donor[];
    /** The latest donations, newest first */
    recent: Donation[];
};

/** A made-up sale in the hub's preview: `row` is the row's name as the board shows it */
export type SimulatedSale = { row: string; name: string; amountKr: number; at: string };

/** GET /api/hub: every board, and the one shown on / */
export type HubState = { active: string; boards: BoardConfig[] };

/** PUT, DELETE and POST under /api/hub. `saved` is false if the file could not be written. */
export type HubResult = HubState & { saved: boolean; error?: string };

/** GET /api/hub/products: the Zettle library */
export type HubProduct = { uuid: string; name: string; variants: string[]; image?: string };
