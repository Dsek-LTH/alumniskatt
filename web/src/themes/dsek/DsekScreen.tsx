// The default look: neo-brutalism in the guild colours (web/src/styles.css)

import { Celebration } from "../../components/Celebration.tsx";
import { CommitteeBoard } from "../../components/CommitteeBoard.tsx";
import { DonorBoard } from "../../components/DonorBoard.tsx";
import { Footer } from "../../components/Footer.tsx";
import { Header } from "../../components/Header.tsx";
import { Ticker } from "../../components/Ticker.tsx";
import { NO_TOTALS } from "../../lib/measure.tsx";
import type { ScreenProps } from "../types.ts";

export default function DsekScreen({ data, mode, label, celebrating, rootRef }: ScreenProps) {
    return (
        <div ref={rootRef} className="leaderboard" data-mode={mode === "both" ? undefined : mode}>
            <Header title={data?.board.title ?? ""} totals={data ?? NO_TOTALS} />
            {/* Keyed on the mode, so /rotate fades each board in as it switches */}
            <main key={mode}>
                {data && mode !== "donors" && <CommitteeBoard committees={data.committees} />}
                {data && mode !== "committees" && <DonorBoard donors={data.donors} />}
            </main>
            <Ticker recent={data?.recent ?? []} />
            <Footer updatedAt={data?.updatedAt ?? null} label={label} />
            <Celebration donation={celebrating} />
        </div>
    );
}
