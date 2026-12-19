import { createContext, Fragment, useContext, type ReactNode } from "react";
import { DEFAULT_TEXTS } from "../../../server/presets.ts";
import type { Texts } from "../../../server/types.ts";

/** The board's wording, from the hub. Until the first response, the default wording. */
export const TextsContext = createContext<Texts>(DEFAULT_TEXTS);

export const useTexts = () => useContext(TextsContext);

/** A text's lines without the empty ones, e.g. the footer's steps */
export const lines = (text: string) =>
    text
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean);

/** "Köp **en drink** i baren" → Köp <strong>en drink</strong> i baren */
export function rich(text: string): ReactNode {
    return text.split(/\*\*(.+?)\*\*/).map((part, i) => (i % 2 ? <strong key={i}>{part}</strong> : part));
}

type Placeholder = "belopp" | "antal" | "mål";

/** "gav {belopp} till {mål}" with the amount, the number of items and the target filled in as elements */
export function fill(template: string, values: Partial<Record<Placeholder, ReactNode>>): ReactNode {
    return template.split(/\{(belopp|antal|mål)\}/).map((part, i) =>
        i % 2 ? <Fragment key={i}>{values[part as Placeholder]}</Fragment> : <Fragment key={i}>{rich(part)}</Fragment>,
    );
}
