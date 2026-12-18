import type { Donor } from "../../../server/types.ts";
import { kr } from "../lib/format.ts";
import type { Bump, Climb } from "../lib/hooks.ts";
import { fill, useTexts } from "../lib/texts.tsx";

// Logo paths come from our own API ("logos/kallarmasteriet.svg", or an initials badge
// as a data: URI), never from the till.
/** A committee logo, initials, or a product's picture from Zettle (class "photo", so themes can crop it) */
export function Logo({ src, className = "logo" }: { src: string; className?: string }) {
    const photo = /^https?:/.test(src);
    const url = photo || src.startsWith("data:") ? src : `/${src}`;
    return <img className={photo ? `${className} photo`.trim() : className} src={url} alt="" loading="lazy" />;
}

export function Rank({ n }: { n: number }) {
    return <span className="rank">{n}</span>;
}

/** "▲2" on a row that just moved up two places. Keyed by the climb id, so it replays. */
export function ClimbBadge({ climb }: { climb: Climb | null }) {
    if (!climb) return null;
    return (
        <span key={climb.id} className="climb">
            ▲{climb.by}
        </span>
    );
}

/** "9 st - mest till <logo> Sexmästeriet" */
export function FavouriteLine({ donor }: { donor: Donor }) {
    const texts = useTexts();
    return (
        <span className="sub">
            {donor.donations} st -{" "}
            {fill(texts.favourite, {
                mål: (
                    <>
                        <Logo src={donor.favouriteLogo} className="mini" />
                        {donor.favourite}
                    </>
                ),
            })}
        </span>
    );
}

/** "Kalle Anka" → "KA", shown in a medallion on the top donor's card */
export function Monogram({ name }: { name: string }) {
    const initials = name
        .split(/[\s-]+/)
        .filter(Boolean)
        .slice(0, 2)
        .map((word) => word[0]!.toUpperCase())
        .join("");
    return (
        <span className="monogram" aria-hidden>
            {initials}
        </span>
    );
}

/**
 * The flash behind a row and the floating "+15 kr". Keyed by the bump id,
 * so each new bump remounts them and restarts the animation.
 */
export function BumpEffects({ bump }: { bump: Bump | null }) {
    if (!bump) return null;
    return (
        <>
            <span key={`flash-${bump.id}`} className="flash" aria-hidden />
            {bump.delta > 0 && (
                <span key={`delta-${bump.id}`} className="delta num">
                    +{kr(bump.delta)}
                </span>
            )}
        </>
    );
}
