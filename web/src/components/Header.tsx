import type { Measured } from "../../../server/types.ts";
import { useBump } from "../lib/hooks.ts";
import { useMeasure } from "../lib/measure.tsx";
import { useTexts } from "../lib/texts.tsx";

export function Header({ title, totals }: { title: string; totals: Measured }) {
    const bump = useBump(totals.score);
    const texts = useTexts();
    const measure = useMeasure();
    const extra = measure.extraLong(totals);

    return (
        <header>
            <h1>{title}</h1>
            <div className="total">
                <div className="label" data-text="totalLabel">
                    {texts.totalLabel}
                </div>
                {/* Remounted on every bump to replay the colour flash */}
                <div key={bump?.id ?? 0} className={bump ? "amount num bumped" : "amount num"} data-text={measure.mainText}>
                    {measure.mainLong(totals)}
                </div>
                {extra && (
                    <div className="count" data-text={measure.extraText}>
                        {extra}
                    </div>
                )}
            </div>
        </header>
    );
}
