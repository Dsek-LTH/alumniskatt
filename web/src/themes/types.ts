import type { RefObject } from "react";
import type { Donation, Leaderboard } from "../../../server/types.ts";

export type Mode = "both" | "committees" | "donors";

/**
 * What a theme's screen gets. The theme decides all the markup; the data, which
 * donation to celebrate and the fitting to the screen are worked out for it.
 */
export type ScreenProps = {
    data: Leaderboard | null;
    /** Which boards to show: both, or just one (/committees, /donors, or /rotate in turn) */
    mode: Mode;
    /** The footer's status label: "Live", "Demo" or the date range */
    label: string;
    celebrating: Donation | null;
    /**
     * Goes on the screen's root element. useFitToScreen lowers the --fit CSS variable
     * on it until the page fits without scrolling, so sizes should scale with --fit.
     */
    rootRef: RefObject<HTMLDivElement | null>;
};
