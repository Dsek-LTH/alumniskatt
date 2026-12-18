// Maps Zettle variant names to committee logos in public/logos (from Dsek-LTH/grafik).
// Matched on the start of the name, so both "Sexmästeriet" and "Sexet" work.

const LOGOS: [RegExp, string][] = [
    [/^akt/, "aktivitetsutskottet"],
    [/^alumn/, "alumnigruppen"],
    [/^caf/, "cafemasteriet"],
    [/^(cpu|central)/, "centralprocessorutskottet"],
    [/^fram/, "framtidsutskottet"],
    [/^inf/, "informationsutskottet"],
    [/^(kallar|km)/, "kallarmasteriet"],
    [/^medal/, "medaljelelekommiten"],
    [/^nar/, "naringslivsutskottet"],
    [/^noll/, "nollningsutskottet"],
    [/^sex/, "sexmasteriet"],
    [/^skatt/, "skattmasteriet"],
    [/^(srd|studie)/, "studieradet"],
    [/^tack/, "tackmasteriet"],
    [/^triv/, "trivselradet"],
    [/^valb/, "valberedningen"],
];

/** "Källarmästeriet" → "logos/kallarmasteriet.svg". Committees without a logo get the D-sek symbol. */
export function logoFor(committee: string): string {
    const normalized = committee
        .normalize("NFD")
        .replace(/\p{Diacritic}/gu, "")
        .toLowerCase()
        .trim();
    const match = LOGOS.find(([pattern]) => pattern.test(normalized));
    return `logos/${match ? match[1] : "dsek"}.svg`;
}

const INITIAL_COLOURS = ["#ff6fae", "#9b7bff", "#b8f35b"];

/** "Kalle Anka" → "KA", "Mojito" → "MO" */
export function initials(name: string): string {
    const words = name.split(/[\s-]+/).filter(Boolean);
    const letters = words.length > 1 ? words.slice(0, 2).map((w) => [...w][0]) : [...(words[0] ?? "?")].slice(0, 2);
    return letters.join("").toUpperCase();
}

/**
 * A round badge with the name's initials, as an SVG data URI, for boards that rank
 * something other than committees. The colour follows from the name, so it stays put.
 */
export function initialsLogo(name: string): string {
    const text = initials(name).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
    const hash = [...name].reduce((h, c) => (h * 31 + c.codePointAt(0)!) >>> 0, 0);
    const fill = INITIAL_COLOURS[hash % INITIAL_COLOURS.length];
    const svg =
        `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">` +
        `<circle cx="50" cy="50" r="46" fill="${fill}" stroke="#111" stroke-width="6"/>` +
        `<text x="50" y="50" dy="0.35em" text-anchor="middle" font-family="Impact, 'Arial Black', sans-serif" font-size="40" fill="#111">${text}</text>` +
        `</svg>`;
    return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}
