/** 150000 öre → "1 500 kr" */
export const kr = (ore: number) => `${Math.round(ore / 100).toLocaleString("sv-SE")} kr`;

export const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** ["A"] → "A", ["A", "B", "C"] → "A, B och C", ["A", "B", "C", "D"] → "A, B och 2 till" */
export function nameList(names: string[], shown = 2): string {
    if (names.length > shown + 1) return `${names.slice(0, shown).join(", ")} och ${names.length - shown} till`;
    return names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} och ${names.at(-1)}`;
}

/** "2026-10-24T19:43:00.000Z" → "21:43", in the screen's time zone */
export const clock = (timestamp: string) =>
    new Date(timestamp).toLocaleTimeString("sv-SE", { hour: "2-digit", minute: "2-digit" });

/**
 * Ranks for totals sorted highest first, where equal totals share a rank:
 * [300, 200, 200, 100] → [1, 2, 2, 4]
 */
export function sharedRanks(totals: number[]): number[] {
    const ranks: number[] = [];
    totals.forEach((total, i) => ranks.push(i > 0 && total === totals[i - 1] ? ranks[i - 1]! : i + 1));
    return ranks;
}

/** A date as "2026-12-19", as the URLs take it */
export const isoDay = (date = new Date()) => date.toLocaleDateString("sv-SE");

/** The day `n` days ago, as "2026-11-19" */
export const daysAgo = (n: number) => isoDay(new Date(Date.now() - n * 86_400_000));

/**
 * A board's rows as the screens lay them out: the leader, the rest of those who sold, and
 * the rows at 0 (Skamvrån), with shared ranks, the bar scale (the leader's score) and
 * who shares first place
 */
export function splitRows<T extends { name: string; score: number }>(rows: T[]) {
    const active = rows.filter((r) => r.score > 0);
    const idle = rows.filter((r) => r.score <= 0);
    const [leader, ...rest] = active;
    return {
        leader,
        rest,
        idle,
        // Bars are drawn relative to the leader
        max: Math.max(1, leader?.score ?? 1),
        ranks: sharedRanks(active.map((r) => r.score)),
        tiedWith: leader ? rest.filter((r) => r.score === leader.score).map((r) => r.name) : [],
    };
}
