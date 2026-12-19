import { initials } from "../../../server/logos.ts";
import type { Donation, Donor } from "../../../server/types.ts";
import { kr } from "../lib/format.ts";
import type { Bump, Climb } from "../lib/hooks.ts";
import { useMeasure } from "../lib/measure.tsx";
import { fill, useTexts } from "../lib/texts.tsx";

/**
 * A row's picture from Zettle (class "photo", so themes can crop it), or for a row without
 * one its initials ("initials:MO:2" from the server), drawn here so each theme styles them
 * (class "initials", and data-tone 0–2 for a colour)
 */
export function Logo({ src, className = "logo" }: { src: string; className?: string }) {
    const initials = /^initials:([^:]*):(\d)$/.exec(src);
    if (initials) {
        return (
            <span className={`${className} initials`.trim()} data-tone={initials[2]} aria-hidden>
                <span>{initials[1]}</span>
            </span>
        );
    }
    const photo = /^https?:/.test(src);
    return <img className={photo ? `${className} photo`.trim() : className} src={src} alt="" loading="lazy" />;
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

/** "9 st - mest till <logo> Sexmästeriet", with whichever total the board doesn't show big */
export function FavouriteLine({ donor }: { donor: Donor }) {
    const texts = useTexts();
    const extra = useMeasure().extra(donor);
    return (
        <span className="sub" data-text="favourite">
            {extra && <>{extra} - </>}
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
    return (
        <span className="monogram" aria-hidden>
            {initials(name)}
        </span>
    );
}

/** "köpte <logo> Mojito för 50 kr": the board's line for a purchase, after the buyer's name. `bold` sets the row's name in bold too. */
export function DonationLine({ donation, bold = true }: { donation: Donation; bold?: boolean }) {
    const texts = useTexts();
    return fill(texts.donation, {
        belopp: <b className="num">{kr(donation.amount)}</b>,
        antal: <b className="num">{donation.quantity}</b>,
        mål: (
            <>
                <Logo src={donation.logo} className="mini" />
                {bold ? <b>{donation.committee}</b> : donation.committee}
            </>
        ),
    });
}

/**
 * The flash behind a row and the floating "+15 kr". Keyed by the bump id,
 * so each new bump remounts them and restarts the animation.
 */
export function BumpEffects({ bump }: { bump: Bump | null }) {
    const measure = useMeasure();
    if (!bump) return null;
    const delta = measure.delta(bump.delta);
    return (
        <>
            <span key={`flash-${bump.id}`} className="flash" aria-hidden />
            {bump.delta > 0 && delta && (
                <span key={`delta-${bump.id}`} className="delta num">
                    +{delta}
                </span>
            )}
        </>
    );
}
