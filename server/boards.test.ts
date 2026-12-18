import { expect, test } from "bun:test";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createBoards, parseBoard } from "./boards.ts";
import { ALUMNISKATT_TEXTS, PRESETS } from "./presets.ts";
import type { BoardConfig } from "./types.ts";

const board = (id: string, extra: Partial<BoardConfig> = {}): BoardConfig => ({
    id,
    productUuids: [],
    ...PRESETS[0]!.preset,
    ...extra,
});

const tempFile = () => join(mkdtempSync(join(tmpdir(), "boards-")), "boards.json");

test("a board from the hub gets the default texts it lacks and a default theme", () => {
    const parsed = parseBoard({ id: "cocktails", title: " Cocktails ", productUuids: ["a", "a"], groupBy: "product", texts: { newItem: "Skål!" } });
    expect(parsed).toMatchObject({ title: "Cocktails", productUuids: ["a"], logos: true, showDonors: true, theme: "dsek" });
    expect(parsed.texts).toEqual({ ...ALUMNISKATT_TEXTS, newItem: "Skål!" });
});

test("bad boards are rejected", () => {
    const ok = { id: "ok", title: "Ok", productUuids: [], groupBy: "variant" };
    expect(() => parseBoard({ ...ok, id: "Not OK" })).toThrow();
    expect(() => parseBoard({ ...ok, id: "../etc" })).toThrow();
    expect(() => parseBoard({ ...ok, title: "" })).toThrow();
    expect(() => parseBoard({ ...ok, groupBy: "drink" })).toThrow();
    expect(() => parseBoard({ ...ok, productUuids: "abc" })).toThrow();
});

test("boards are seeded the first time, saved on every change and read back", () => {
    const path = tempFile();
    const boards = createBoards(path, { active: "a", boards: [board("a")] });
    expect(JSON.parse(readFileSync(path, "utf8")).active).toBe("a");

    expect(boards.save(board("b", { title: "Cocktails" })).saved).toBe(true);
    boards.activate("b");
    const again = createBoards(path, { active: "x", boards: [board("x")] });
    expect(again.state().active).toBe("b");
    expect(again.state().boards.map((b) => b.id)).toEqual(["a", "b"]);
});

test("the board on the screens can't be deleted, the others can", () => {
    const boards = createBoards(tempFile(), { active: "a", boards: [board("a"), board("b")] });
    expect(() => boards.remove("a")).toThrow();
    expect(boards.remove("b").boards.map((b) => b.id)).toEqual(["a"]);
    expect(() => boards.activate("b")).toThrow();
});

test("changes still apply when the file can't be written, and say so", () => {
    const boards = createBoards("/dev/null/boards.json", { active: "a", boards: [board("a")] });
    const result = boards.save(board("b"));
    expect(result.saved).toBe(false);
    expect(result.error).toContain("Could not save");
    expect(boards.get("b")).toBeDefined();
});

test("listeners hear about every change", () => {
    const boards = createBoards(tempFile(), { active: "a", boards: [board("a"), board("b")] });
    let calls = 0;
    boards.subscribe(() => calls++);
    boards.activate("b");
    boards.save(board("a", { title: "New" }));
    expect(calls).toBe(2);
});
