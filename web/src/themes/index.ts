// The looks a board can pick in the hub. A theme is a React component that renders the
// whole screen (see ScreenProps), with its own markup and CSS, so a theme can be a
// different design rather than different colours.
//
// To add a theme: create web/src/themes/<id>/<Name>Screen.tsx with a default export
// taking ScreenProps, keep its CSS under its own root class so it can't leak into the
// other themes, and add it below. Themes other than the default load only when shown.

import { lazy, type ComponentType } from "react";
import DsekScreen from "./dsek/DsekScreen.tsx";
import type { ScreenProps } from "./types.ts";

export type Theme = {
    id: string;
    label: string;
    description: string;
    /** Colours for the hub's theme picker */
    swatch: string[];
    Screen: ComponentType<ScreenProps>;
};

export const DEFAULT_THEME = "dsek";

export const THEMES: Theme[] = [
    {
        id: DEFAULT_THEME,
        label: "D-sek",
        description: "Neobrutalism i rosa, lila och limegrönt",
        swatch: ["#ff6fae", "#9b7bff", "#b8f35b", "#111111"],
        Screen: DsekScreen,
    },
    {
        id: "christmas",
        label: "Jul",
        description: "Modern nordisk jul: tomtens lista, adventskalender och snö",
        swatch: ["#12352a", "#e5484d", "#e9c46a", "#f4efe6"],
        Screen: lazy(() => import("./christmas/ChristmasScreen.tsx")),
    },
];

export const themeById = (id: string | undefined): Theme => THEMES.find((t) => t.id === id) ?? THEMES[0]!;
