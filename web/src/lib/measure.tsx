import { createContext, useContext } from "react";
import type { BoardView, Measure, Measured } from "../../../server/types.ts";
import { kr, plural } from "./format.ts";
import { useTexts } from "./texts.tsx";

/** What the board ranks by and what it shows, from the hub */
export const MeasureContext = createContext<Pick<BoardView, "rankBy" | "show">>({ rankBy: "amount", show: "both" });

/** The totals before there is any data */
export const NO_TOTALS: Measured = { total: 0, quantity: 0, score: 0 };

type Totals = Pick<Measured, "total" | "quantity">;

/**
 * Formats a total the way the board shows it. `main` is the big number: the one the
 * board ranks by, or the only one it shows. `extra` is the other one, when it shows both,
 * else null. `delta` is a rise in the score ("+15 kr", "+2 st"), or null when the board
 * doesn't show what it ranks by.
 */
export function useMeasure() {
    const { rankBy, show } = useContext(MeasureContext);
    const texts = useTexts();
    const main: Measure = show === "both" ? rankBy : show;
    const extra: Measure | null = show === "both" ? (rankBy === "amount" ? "quantity" : "amount") : null;
    const short = (m: Measure, x: Totals) => (m === "amount" ? kr(x.total) : `${x.quantity.toLocaleString("sv-SE")} st`);
    const long = (m: Measure, x: Totals) => (m === "amount" ? kr(x.total) : plural(x.quantity, texts.countOne, texts.countMany));
    // Which board texts a total's words come from, for the hub's highlight (data-text)
    const words = (m: Measure | null) => (m === "quantity" ? "countOne countMany" : undefined);
    return {
        mainText: words(main),
        extraText: words(extra),
        main: (x: Totals) => short(main, x),
        /** The big total in the header: items sold get the board's own word, "45 cocktails" */
        mainLong: (x: Totals) => long(main, x),
        extra: (x: Totals) => (extra ? short(extra, x) : null),
        extraLong: (x: Totals) => (extra ? long(extra, x) : null),
        delta: (score: number) => (main !== rankBy ? null : rankBy === "amount" ? kr(score) : `${score} st`),
    };
}
