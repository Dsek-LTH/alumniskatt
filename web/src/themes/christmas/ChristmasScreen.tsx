// Jul: a modern Nordic Christmas. Cards on a deep pine night (or a snowy day
// before 18), a garland of warm lights and a flat forest along the bottom. The committees
// are Santa's list, with the ones at 0 kr getting coal in the stocking; the donors are an
// advent calendar whose tiles open as they climb in; new purchases drop in as a gift card.
// All of it is styled in christmas.css, under .xmas.

import { AnimatePresence, motion } from "motion/react";
import { useEffect, type CSSProperties } from "react";
import type { Committee, Donation, Donor, Measured } from "../../../../server/types.ts";
import { Status } from "../../components/Footer.tsx";
import { Ticker } from "../../components/Ticker.tsx";
import { rowMotion } from "../../components/rows.tsx";
import { DonationLine, FavouriteLine, Logo, Monogram } from "../../components/ui.tsx";
import { nameList, sharedRanks, splitRows } from "../../lib/format.ts";
import { useBump, useChangeCount } from "../../lib/hooks.ts";
import { NO_TOTALS, useMeasure } from "../../lib/measure.tsx";
import { lines, rich, useTexts } from "../../lib/texts.tsx";
import type { ScreenProps } from "../types.ts";
import "./christmas.css";

const FONTS =
    "https://fonts.googleapis.com/css2?family=Fraunces:ital,opsz,wght@0,9..144,500..700;1,9..144,500..700&family=DM+Sans:opsz,wght@9..40,400..800&display=swap";

/** Loads the theme's webfonts once, the first time a Christmas board is shown */
function useFonts() {
    useEffect(() => {
        if (document.querySelector(`link[href="${FONTS}"]`)) return;
        const link = Object.assign(document.createElement("link"), { rel: "stylesheet", href: FONTS });
        document.head.append(link);
    }, []);
}

export default function ChristmasScreen({ data, mode, label, celebrating, rootRef }: ScreenProps) {
    useFonts();
    const texts = useTexts();
    const measure = useMeasure();
    const totals = data ?? NO_TOTALS;
    const bump = useBump(totals.score);
    const extra = measure.extraLong(totals);

    return (
        <div ref={rootRef} className="xmas" data-mode={mode === "both" ? undefined : mode} data-celebrating={celebrating ? "" : undefined}>
            <Sky />
            <FairyLights />

            <header className="xm-header">
                <h1>{data?.board.title}</h1>
                <div className="xm-total">
                    <span className="xm-total-label" data-text="totalLabel">
                        {texts.totalLabel}
                    </span>
                    <span key={bump?.id ?? 0} className={bump ? "xm-total-amount num bumped" : "xm-total-amount num"} data-text={measure.mainText}>
                        {measure.mainLong(totals)}
                    </span>
                    {extra && (
                        <span className="xm-total-count" data-text={measure.extraText}>
                            {extra}
                        </span>
                    )}
                </div>
            </header>

            <main key={mode}>
                {data && mode !== "donors" && <NiceList committees={data.committees} />}
                {data && mode !== "committees" && <AdventCalendar donors={data.donors} />}
            </main>

            <div className="xm-ticker">
                <Ticker recent={data?.recent ?? []} />
            </div>

            <footer className="xm-footer">
                <ol className="xm-steps" data-text="steps">
                    {lines(texts.steps).map((step, i) => (
                            <li key={i}>
                                <b className="xm-step">{i + 1}</b>
                                <span>{rich(step)}</span>
                            </li>
                        ))}
                </ol>
                <Status updatedAt={data?.updatedAt ?? null} label={label} />
            </footer>

            <GiftTag donation={celebrating} />
        </div>
    );
}

/* ---------- scenery ---------- */

/** Up to this many waiting products are shown as cards */
const FEW = 6;

/** A flat forest of firs along the bottom: [left %, height %, width %] */
const FIRS = [
    [2, 55, 4], [5, 80, 5.5], [9, 45, 3.5], [14, 65, 4.5], [21, 40, 3], [27, 70, 5], [31, 50, 3.5],
    [38, 35, 3], [46, 60, 4.5], [52, 42, 3], [58, 75, 5.5], [63, 48, 3.5], [70, 38, 3],
    [76, 66, 5], [81, 88, 6], [86, 52, 4], [91, 70, 5], [96, 45, 3.5],
];

/** Stars, two layers of falling snow and a forest silhouette, behind everything */
function Sky() {
    return (
        <div className="xm-sky" aria-hidden>
            <div className="xm-stars" />
            <div className="xm-snow xm-snow-far" />
            <div className="xm-snow xm-snow-near" />
            <svg className="xm-forest" viewBox="0 0 100 100" preserveAspectRatio="none">
                {FIRS.map(([x, h, w], i) => (
                    <polygon key={i} points={`${x! - w!} 100 ${x} ${100 - h!} ${x! + w!} 100`} />
                ))}
            </svg>
        </div>
    );
}

const BULBS = 34;
const SCALLOPS = 4;
// Mostly warm white, now and then red or gold
const BULB_COLOURS = ["#ffe7b0", "#ffe7b0", "#e5484d", "#ffe7b0", "#e9c46a", "#ffe7b0"];

/** A garland of small lights sagging across the top in a few loops, twinkling in turn while a purchase is celebrated */
function FairyLights() {
    // The wire as SVG; the bulbs hang from points along it
    const wire = Array.from({ length: SCALLOPS }, (_, i) => {
        const x0 = (i / SCALLOPS) * 1000;
        const x1 = ((i + 1) / SCALLOPS) * 1000;
        return `${i === 0 ? `M${x0} 4` : ""}Q${(x0 + x1) / 2} 64 ${x1} 4`;
    }).join("");
    return (
        <div className="xm-lights" aria-hidden>
            <svg viewBox="0 0 1000 40" preserveAspectRatio="none">
                <path d={wire} />
            </svg>
            {Array.from({ length: BULBS }, (_, i) => {
                const t = (i + 0.5) / BULBS;
                const s = (t * SCALLOPS) % 1;
                // Halfway along a quadratic curve from 4 down to its control point at 64 is 34
                const y = 4 + 4 * s * (1 - s) * 30;
                const style = {
                    left: `${t * 100}%`,
                    top: `${(y / 40) * 100}%`,
                    "--bulb": BULB_COLOURS[i % BULB_COLOURS.length],
                    "--delay": `${(i * 0.37) % 3}s`,
                    "--tilt": `${(s - 0.5) * -50}deg`,
                } as CSSProperties;
                return <i key={i} style={style} />;
            })}
        </div>
    );
}

/* ---------- committees: Santa's list ---------- */

function NiceList({ committees }: { committees: Committee[] }) {
    const texts = useTexts();
    const measure = useMeasure();
    const { leader, rest, idle, max, ranks, tiedWith } = splitRows(committees);
    const leaderChanges = useChangeCount(leader?.name ?? "");

    return (
        <section className="xm-list">
            <div className="xm-paper">
                <h2 data-text="groupHeading">{texts.groupHeading}</h2>

                {leader ? (
                    <Leader
                        key="leader"
                        name={leader.name}
                        totals={leader}
                        logo={leader.logo}
                        sub={measure.extraLong(leader)}
                        tiedWith={tiedWith}
                        leaderChanges={leaderChanges}
                    />
                ) : (
                    <div className="xm-leader xm-leader-empty">
                        <span className="xm-seal">?</span>
                        <div>
                            <div className="xm-leader-name">Vem hamnar överst?</div>
                            <div className="xm-leader-sub" data-text="groupEmpty">
                                {texts.groupEmpty}
                            </div>
                        </div>
                    </div>
                )}

                {leader ? (
                    <ol data-fit-cut data-fit-rows style={{ "--rows": Math.max(1, Math.ceil(rest.length / 2)), "--count": rest.length } as CSSProperties}>
                        <AnimatePresence initial={false} mode="popLayout">
                            {rest.map((c, i) => (
                                <ListRow key={c.name} committee={c} rank={ranks[i + 1]!} max={max} />
                            ))}
                        </AnimatePresence>
                    </ol>
                ) : (
                    // A few, e.g. some drinks, are shown as cards with big pictures
                    <ul className="xm-waiting" data-fit-cut data-few={committees.length <= FEW || undefined}>
                        {committees.map((c) => (
                            <li key={c.name}>
                                <Logo src={c.logo} />
                                <span>{c.name}</span>
                            </li>
                        ))}
                    </ul>
                )}

                {leader && idle.length > 0 && (
                    <p className="xm-coal">
                        <strong>Kol i strumpan</strong>
                        {idle.map((c) => (
                            <span key={c.name}>
                                <i className="xm-lump" aria-hidden />
                                {c.name}
                            </span>
                        ))}
                    </p>
                )}
            </div>
        </section>
    );
}

function Leader(props: { name: string; totals: Measured; logo: string; sub: string | null; tiedWith: string[]; leaderChanges: number }) {
    const bump = useBump(props.totals.score, props.name.toLowerCase());
    const measure = useMeasure();
    return (
        <div className="xm-leader">
            {bump && <span key={`glow-${bump.id}`} className="xm-glow" aria-hidden />}
            {props.leaderChanges > 0 && (
                <span key={props.leaderChanges} className="xm-new-leader">
                    Ny etta!
                </span>
            )}
            <span className="xm-seal">
                <Logo src={props.logo} />
            </span>
            <div className="xm-leader-text">
                <div className="xm-leader-name">{props.name}</div>
                <div className="xm-leader-sub" data-text={measure.extraText}>
                    {props.sub}
                    {props.tiedWith.length > 0 && <>{props.sub && " · "}delar förstaplatsen med {nameList(props.tiedWith)}</>}
                </div>
            </div>
            <span key={bump?.id ?? 0} className={bump ? "xm-leader-money num stamped" : "xm-leader-money num"}>
                {measure.main(props.totals)}
            </span>
        </div>
    );
}

function ListRow({ committee, rank, max, ref }: { committee: Committee; rank: number; max: number; ref?: React.Ref<HTMLLIElement> }) {
    const bump = useBump(committee.score);
    const measure = useMeasure();
    const delta = bump && measure.delta(bump.delta);
    const extra = measure.extra(committee);
    return (
        <motion.li ref={ref} {...rowMotion} className={rank <= 3 ? "xm-row podium" : "xm-row"}>
            {bump && <span key={`flash-${bump.id}`} className="xm-flash" aria-hidden />}
            {bump && bump.delta > 0 && delta && (
                <span key={`delta-${bump.id}`} className="xm-delta num">
                    +{delta}
                </span>
            )}
            <span className="xm-rank">{rank}</span>
            <Logo src={committee.logo} />
            <span className="xm-row-name">{committee.name}</span>
            <span className="xm-row-money num">
                {measure.main(committee)}
                {extra && <small className="xm-money-extra">{extra}</small>}
            </span>
            <span className="xm-ribbon" aria-hidden>
                <span style={{ width: `${(committee.score / max) * 100}%` }} />
            </span>
        </motion.li>
    );
}

/* ---------- donors: the advent calendar ---------- */

const DOORS = 10;

function AdventCalendar({ donors }: { donors: Donor[] }) {
    const texts = useTexts();
    const ranks = sharedRanks(donors.map((d) => d.score));
    return (
        <section className="xm-calendar">
            <h2 data-text="donorHeading">{texts.donorHeading}</h2>
            <ol className="xm-doors">
                {Array.from({ length: DOORS }, (_, i) => {
                    const donor = donors[i];
                    return donor ? (
                        <OpenDoor key={i} donor={donor} rank={ranks[i]!} first={i === 0} />
                    ) : (
                        <li key={i} className={i === 0 ? "xm-door closed first" : "xm-door closed"}>
                            <span className="xm-door-number">{i + 1}</span>
                            {i === 0 && (
                                <span className="xm-door-hint" data-text="donorEmpty">
                                    {texts.donorEmpty}
                                </span>
                            )}
                        </li>
                    );
                })}
            </ol>
        </section>
    );
}

function OpenDoor({ donor, rank, first }: { donor: Donor; rank: number; first: boolean }) {
    const bump = useBump(donor.score);
    const measure = useMeasure();
    return (
        <li className={first ? "xm-door open first" : "xm-door open"}>
            {/* Keyed on the donor, so the tile opens again for whoever moves in */}
            <span key={donor.name.toLowerCase()} className="xm-door-inside">
                {bump && <span key={`flash-${bump.id}`} className="xm-flash" aria-hidden />}
                <span className="xm-door-rank">{rank}</span>
                {first && <Monogram name={donor.name} />}
                <span className="xm-door-text">
                    <span className="xm-door-name">{donor.name}</span>
                    <FavouriteLine donor={donor} />
                </span>
                <span className="xm-door-money num">{measure.main(donor)}</span>
            </span>
        </li>
    );
}

/* ---------- a new purchase: a gift card with a bow ---------- */

const SPARKS = Array.from({ length: 22 }, (_, i) => {
    const angle = (i / 22) * Math.PI * 2;
    const distance = 22 + ((i * 41) % 18);
    return {
        "--dx": `${Math.cos(angle) * distance}vw`,
        "--dy": `${Math.sin(angle) * distance * 0.75}vh`,
        "--delay": `${(i % 4) * 50}ms`,
        "--size": `${0.5 + (i % 3) * 0.25}em`,
    } as CSSProperties;
});

function GiftTag({ donation }: { donation: Donation | null }) {
    const texts = useTexts();
    return (
        <div className="xm-celebration" aria-live="polite">
            <AnimatePresence>
                {donation && (
                    <motion.div
                        key={donation.id}
                        className="xm-tag"
                        initial={{ y: "-60vh", opacity: 0, scale: 0.9 }}
                        animate={{ y: 0, opacity: 1, scale: 1 }}
                        exit={{ y: 30, opacity: 0, scale: 0.96, transition: { duration: 0.4, ease: "easeIn" } }}
                        transition={{ type: "spring", stiffness: 170, damping: 18 }}
                    >
                        <span className="xm-bow" aria-hidden />
                        <span className="xm-tag-label" data-text="newItem">
                            {texts.newItem}
                        </span>
                        <span className="xm-tag-name">{donation.name || "Någon"}</span>
                        <span className="xm-tag-line" data-text="donation">
                            <DonationLine donation={donation} />
                        </span>
                        <span className="xm-sparks" aria-hidden>
                            {SPARKS.map((style, i) => (
                                <i key={i} style={style} />
                            ))}
                        </span>
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    );
}
