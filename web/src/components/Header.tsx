import { kr, plural } from "../lib/format.ts";
import { useBump } from "../lib/hooks.ts";
import { useTexts } from "../lib/texts.tsx";

export function Header({ title, total, donations }: { title: string; total: number; donations: number }) {
    const bump = useBump(total);
    const texts = useTexts();

    return (
        <header>
            <h1>{title}</h1>
            <div className="total">
                <div className="label">{texts.totalLabel}</div>
                {/* Remounted on every bump to replay the colour flash */}
                <div key={bump?.id ?? 0} className={bump ? "amount num bumped" : "amount num"}>
                    {kr(total)}
                </div>
                <div className="count">{plural(donations, texts.countOne, texts.countMany)}</div>
            </div>
        </header>
    );
}
