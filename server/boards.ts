// The boards set up in the hub, and which one / shows, kept in a JSON file
// (DATA_DIR/boards.json) so they survive a restart. The sales themselves are never
// stored: Zettle stays the source of truth.

import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { ALUMNISKATT_TEXTS, TEXT_KEYS } from "./presets.ts";
import { HttpError } from "./server.ts";
import type { BoardConfig, HubResult, HubState, Texts } from "./types.ts";

const ID = /^[a-z0-9][a-z0-9-]{0,39}$/;
const MAX_TEXT = 300;

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null;

function text(value: unknown, field: string, fallback?: string): string {
    if (value === undefined && fallback !== undefined) return fallback;
    if (typeof value !== "string") throw new HttpError(400, `${field} must be text`);
    const trimmed = value.trim();
    if (trimmed.length > MAX_TEXT) throw new HttpError(400, `${field} is too long`);
    return trimmed;
}

/** Checks a board from the hub or the file. Missing texts get the alumniskatt wording. */
export function parseBoard(input: unknown): BoardConfig {
    if (!isObject(input)) throw new HttpError(400, "Expected a board");
    const id = text(input.id, "id");
    if (!ID.test(id)) throw new HttpError(400, "id must be lowercase letters, digits and dashes, e.g. cocktails");
    const title = text(input.title, "title");
    if (!title) throw new HttpError(400, "title must not be empty");
    const productUuids = input.productUuids;
    if (!Array.isArray(productUuids) || !productUuids.every((p) => typeof p === "string")) {
        throw new HttpError(400, "productUuids must be a list of product uuids");
    }
    if (input.groupBy !== "variant" && input.groupBy !== "product") throw new HttpError(400, 'groupBy must be "variant" or "product"');
    const prefixes = input.stripPrefixes ?? [];
    if (!Array.isArray(prefixes) || !prefixes.every((p) => typeof p === "string")) {
        throw new HttpError(400, "stripPrefixes must be a list of texts");
    }
    const texts = isObject(input.texts) ? input.texts : {};
    return {
        id,
        title,
        productUuids: [...new Set(productUuids as string[])],
        groupBy: input.groupBy,
        stripPrefixes: (prefixes as string[]).map((p, i) => text(p, `stripPrefixes[${i}]`)).filter(Boolean),
        logos: input.logos !== false,
        showDonors: input.showDonors !== false,
        theme: text(input.theme, "theme", "dsek") || "dsek",
        texts: Object.fromEntries(
            TEXT_KEYS.map((key) => [key, text(texts[key], `texts.${key}`, ALUMNISKATT_TEXTS[key])]),
        ) as Texts,
    };
}

export function parseState(input: unknown): HubState {
    if (!isObject(input) || !Array.isArray(input.boards)) throw new Error("Expected { active, boards }");
    const boards = input.boards.map(parseBoard);
    if (boards.length === 0) throw new Error("There must be at least one board");
    const active = boards.some((b) => b.id === input.active) ? (input.active as string) : boards[0]!.id;
    return { active, boards };
}

/**
 * The boards, read from `path` at startup, or `seed` the first time. Every change is
 * written back at once; if that fails (e.g. no volume mounted) it still applies until
 * the server restarts, and the hub says so.
 */
export function createBoards(path: string, seed: HubState) {
    let state: HubState;
    if (existsSync(path)) {
        state = parseState(JSON.parse(readFileSync(path, "utf8")));
    } else {
        state = seed;
        const { error } = write();
        console.log(error ? `[boards] ${error}` : `[boards] created ${path}`);
    }
    const listeners = new Set<() => void>();

    function write(): { saved: boolean; error?: string } {
        try {
            mkdirSync(dirname(path), { recursive: true });
            // Write a copy and swap it in, so a crash never leaves half a file
            writeFileSync(`${path}.tmp`, JSON.stringify(state, null, 2));
            renameSync(`${path}.tmp`, path);
            return { saved: true };
        } catch (e) {
            const error = `Could not save ${path}: ${e instanceof Error ? e.message : String(e)}`;
            console.error(`[boards] ${error}`);
            return { saved: false, error };
        }
    }

    function commit(next: HubState): HubResult {
        state = next;
        const result = { ...state, ...write() };
        listeners.forEach((listener) => listener());
        return result;
    }

    const find = (id: string) => {
        const board = state.boards.find((b) => b.id === id);
        if (!board) throw new HttpError(404, `No board "${id}"`);
        return board;
    };

    return {
        state: (): HubState => state,
        get: (id: string): BoardConfig | undefined => state.boards.find((b) => b.id === id),
        active: (): BoardConfig => find(state.active),

        /** Creates the board, or replaces the one with the same id */
        save(board: BoardConfig): HubResult {
            const exists = state.boards.some((b) => b.id === board.id);
            const boards = exists ? state.boards.map((b) => (b.id === board.id ? board : b)) : [...state.boards, board];
            return commit({ ...state, boards });
        },

        remove(id: string): HubResult {
            find(id);
            if (id === state.active) throw new HttpError(409, "The board on the screens can't be deleted; show another one first");
            return commit({ ...state, boards: state.boards.filter((b) => b.id !== id) });
        },

        activate(id: string): HubResult {
            find(id);
            return commit({ ...state, active: id });
        },

        /** Calls `listener` after every change. Returns a function that unsubscribes. */
        subscribe(listener: () => void) {
            listeners.add(listener);
            return () => listeners.delete(listener);
        },
    };
}

export type Boards = ReturnType<typeof createBoards>;
