import { expect, test } from "bun:test";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createBoards, parseBoard } from "./boards.ts";
import { DEFAULT_TEXTS, NEW_BOARD } from "./presets.ts";
import type { BoardConfig } from "./types.ts";

const board = (id: string, extra: Partial<BoardConfig> = {}): BoardConfig => ({
    ...NEW_BOARD,
    id,
    ...extra,
});

const tempFile = () => join(mkdtempSync(join(tmpdir(), "boards-")), "boards.json");

/** Boards with these ids, the first one on the screens */
function withBoards(...ids: string[]) {
    const boards = createBoards(tempFile());
    for (const id of ids) boards.save(board(id));
    return boards;
}

test("a board from the hub gets the default texts it lacks and a default theme", () => {
    const parsed = parseBoard({ id: "cocktails", title: " Cocktails ", productUuids: ["a", "a"], groupBy: "product", texts: { newItem: "Skål!" } });
    expect(parsed).toMatchObject({ title: "Cocktails", productUuids: ["a"], theme: "dsek" });
    expect(parsed.texts).toEqual({ ...DEFAULT_TEXTS, newItem: "Skål!" });
});

test("bad boards are rejected", () => {
    const ok = { id: "ok", title: "Ok", productUuids: [], groupBy: "variant" };
    expect(() => parseBoard({ ...ok, id: "Not OK" })).toThrow();
    expect(() => parseBoard({ ...ok, id: "../etc" })).toThrow();
    expect(() => parseBoard({ ...ok, title: "" })).toThrow();
    expect(() => parseBoard({ ...ok, groupBy: "drink" })).toThrow();
    expect(() => parseBoard({ ...ok, productUuids: "abc" })).toThrow();
});

test("there are no boards the first time, and the first board made goes on the screens", () => {
    const path = tempFile();
    const boards = createBoards(path);
    expect(JSON.parse(readFileSync(path, "utf8"))).toEqual({ active: null, boards: [] });
    expect(boards.active()).toBeUndefined();

    boards.save(board("a"));
    expect(boards.active()?.id).toBe("a");
});

test("boards are saved on every change and read back", () => {
    const path = tempFile();
    const boards = createBoards(path);
    boards.save(board("a"));
    expect(boards.save(board("b", { title: "Cocktails" })).saved).toBe(true);
    boards.activate("b");
    const again = createBoards(path);
    expect(again.state().active).toBe("b");
    expect(again.state().boards.map((b) => b.id)).toEqual(["a", "b"]);
});

test("the board on the screens can't be deleted, the others can", () => {
    const boards = withBoards("a", "b");
    expect(() => boards.remove("a")).toThrow();
    expect(boards.remove("b").boards.map((b) => b.id)).toEqual(["a"]);
    expect(() => boards.activate("b")).toThrow();
});

test("changes still apply when the file can't be written, and say so", () => {
    const boards = createBoards("/dev/null/boards.json");
    const result = boards.save(board("b"));
    expect(result.saved).toBe(false);
    expect(result.error).toContain("Could not save");
    expect(boards.get("b")).toBeDefined();
});

test("old boards with the logo and donor board settings still load", () => {
    const parsed = parseBoard({ ...board("old"), logos: true, showDonors: false });
    expect(parsed).not.toHaveProperty("logos");
    expect(parsed).not.toHaveProperty("showDonors");
});

test("listeners hear about every change", () => {
    const boards = withBoards("a", "b");
    let calls = 0;
    boards.subscribe(() => calls++);
    boards.activate("b");
    boards.save(board("a", { title: "New" }));
    expect(calls).toBe(2);
});

test("a board can be renamed, and stays on the screens", () => {
    const boards = withBoards("a", "b");
    const result = boards.save(board("ny-a", { title: "Ny" }), "a");
    expect(result.boards.map((b) => b.id)).toEqual(["ny-a", "b"]);
    expect(result.active).toBe("ny-a");
    expect(() => boards.save(board("b"), "ny-a")).toThrow();
    expect(() => boards.save(board("c"), "missing")).toThrow();
});
