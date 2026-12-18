// Shared by the server and the hub (web/), so it must not import anything Bun-specific.
/** "s0 - Drink - Mojito" without the prefix "s0 - Drink -" → "Mojito". The longest matching prefix wins. */
export function stripName(name: string, prefixes: string[] = []): string {
    const lower = name.toLowerCase();
    const hit = prefixes
        .filter(Boolean)
        .toSorted((a, b) => b.length - a.length)
        .find((p) => lower.startsWith(p.toLowerCase()));
    return (hit && name.slice(hit.length).trim()) || name;
}
