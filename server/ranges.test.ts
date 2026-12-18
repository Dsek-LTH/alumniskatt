import { expect, test } from "bun:test";
import { parseBound, rangeFromUrl } from "./ranges.ts";

const local = (y: number, m: number, d: number) => new Date(y, m - 1, d).toISOString();

test("a date means local midnight, and the end of that day as ?to", () => {
    expect(parseBound("2026-11-14", false)).toBe(local(2026, 11, 14));
    expect(parseBound("2026-11-14", true)).toBe(local(2026, 11, 15));
    expect(parseBound("2026-11-30", true)).toBe(local(2026, 12, 1));
});

test("date-times are taken as they are", () => {
    expect(parseBound("2026-11-14T18:00:00Z", true)).toBe("2026-11-14T18:00:00.000Z");
});

test("no params means the default board", () => {
    expect(rangeFromUrl("http://x/api/leaderboard?refresh=1")).toBeNull();
});

test("from=to=one date is that whole day; without ?to it runs until now", () => {
    expect(rangeFromUrl("http://x/api/leaderboard?from=2026-11-14&to=2026-11-14")).toEqual({
        start: local(2026, 11, 14),
        end: local(2026, 11, 15),
    });
    expect(rangeFromUrl("http://x/api/leaderboard?from=2026-11-14")).toEqual({ start: local(2026, 11, 14), end: undefined });
});

test("bad ranges are rejected", () => {
    expect(() => rangeFromUrl("http://x/?from=yesterday")).toThrow();
    expect(() => rangeFromUrl("http://x/?to=2026-11-14")).toThrow();
    expect(() => rangeFromUrl("http://x/?from=2026-11-15&to=2026-11-14")).toThrow();
});
