import { useNow } from "../lib/hooks.ts";
import { rich, useTexts } from "../lib/texts.tsx";

export function Footer({ updatedAt, label }: { updatedAt: string | null; label: string }) {
    const steps = useTexts().steps.split("\n").map((s) => s.trim()).filter(Boolean);
    return (
        <footer>
            <div className="steps">
                {steps.map((step, i) => (
                    <span key={i}>
                        <b>{i + 1}</b>
                        {rich(step)}
                    </span>
                ))}
            </div>
            <Status updatedAt={updatedAt} label={label} />
        </footer>
    );
}

// Turns red if the poller has not synced for 3 minutes
export function Status({ updatedAt, label }: { updatedAt: string | null; label: string }) {
    const now = useNow(1000);

    if (!updatedAt) return <span className="status">Väntar på första synken…</span>;

    const ageS = Math.max(0, Math.round((now - Date.parse(updatedAt)) / 1000));
    return (
        <span className={ageS > 180 ? "status stale" : "status"}>
            {ageS < 60 ? `${label} · uppdaterad för ${ageS} s sedan` : `Uppdaterad för ${Math.floor(ageS / 60)} min sedan`}
        </span>
    );
}
