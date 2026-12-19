// Rows without a picture in Zettle get their initials instead, drawn by the screens so
// each theme can style them.

/** How many tones the themes have for initials; the name picks one, so it stays put */
const TONES = 3;

/** "Kalle Anka" → "KA", "Mojito" → "MO" */
export function initials(name: string): string {
    const words = name.split(/[\s-]+/).filter(Boolean);
    const letters = words.length > 1 ? words.slice(0, 2).map((w) => [...w][0]) : [...(words[0] ?? "?")].slice(0, 2);
    return letters.join("").toUpperCase();
}

/**
 * Stands in for a picture on a row without one in Zettle: "initials:MO:2" for "Mojito",
 * the initials and a tone (0–2) that follows from the name. The screens draw it, in
 * their theme's look (see Logo in web/src/components/ui.tsx).
 */
export function initialsLogo(name: string): string {
    const hash = [...name].reduce((h, c) => (h * 31 + c.codePointAt(0)!) >>> 0, 0);
    return `initials:${initials(name)}:${hash % TONES}`;
}
