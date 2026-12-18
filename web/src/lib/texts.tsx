import { createContext, Fragment, useContext, type ReactNode } from "react";
import { ALUMNISKATT_TEXTS } from "../../../server/presets.ts";
import type { Texts } from "../../../server/types.ts";

/** The board's wording, from the hub. Until the first response, the alumniskatt's. */
export const TextsContext = createContext<Texts>(ALUMNISKATT_TEXTS);

export const useTexts = () => useContext(TextsContext);

/** "Köp **alumniskatt** i baren" → Köp <strong>alumniskatt</strong> i baren */
export function rich(text: string): ReactNode {
    return text.split(/\*\*(.+?)\*\*/).map((part, i) => (i % 2 ? <strong key={i}>{part}</strong> : part));
}

/** "gav {belopp} till {mål}" with the amount and target filled in as elements */
export function fill(template: string, values: { belopp?: ReactNode; mål?: ReactNode }): ReactNode {
    return template.split(/\{(belopp|mål)\}/).map((part, i) =>
        i % 2 ? <Fragment key={i}>{values[part as "belopp" | "mål"]}</Fragment> : <Fragment key={i}>{rich(part)}</Fragment>,
    );
}
