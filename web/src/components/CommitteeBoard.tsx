import { AnimatePresence } from "motion/react";
import type { CSSProperties } from "react";
import type { Committee } from "../../../server/types.ts";
import { splitRows } from "../lib/format.ts";
import { useMeasure } from "../lib/measure.tsx";
import { useTexts } from "../lib/texts.tsx";
import { Contenders, EmptyHero } from "./empty.tsx";
import { HeroCard } from "./HeroCard.tsx";
import { CommitteeRow } from "./rows.tsx";
import { Logo } from "./ui.tsx";

export function CommitteeBoard({ committees }: { committees: Committee[] }) {
    // Committees at 0 kr go to Skamvrån instead of taking up rows
    const { leader, rest, idle, max, ranks, tiedWith } = splitRows(committees);
    const texts = useTexts();
    const measure = useMeasure();

    return (
        <section className="board committees-board">
            <h2 data-text="groupHeading">{texts.groupHeading}</h2>

            {leader ? (
                <HeroCard
                    name={leader.name}
                    totals={leader}
                    media={<Logo src={leader.logo} />}
                    sub={
                        <span className="sub" data-text={measure.extraText}>
                            {measure.extraLong(leader)}
                        </span>
                    }
                    tiedWith={tiedWith}
                />
            ) : (
                <>
                    <EmptyHero title="Vem tar ledningen?" sub={texts.groupEmpty} text="groupEmpty" />
                    <Contenders committees={committees} />
                </>
            )}

            {/* Rows per column when the single-board view splits the list in two, and the
                rows in all: a short list is drawn bigger */}
            <ol data-fit-cut data-fit-rows style={{ "--rows": Math.max(1, Math.ceil(rest.length / 2)), "--count": rest.length } as CSSProperties}>
                {/* popLayout: a leaving row stops taking up space at once, so the list
                    never grows taller for a moment and the page doesn't shrink to fit */}
                <AnimatePresence initial={false} mode="popLayout">
                    {rest.map((c, i) => (
                        <CommitteeRow key={c.name} committee={c} rank={ranks[i + 1]!} max={max} />
                    ))}
                </AnimatePresence>
            </ol>

            {leader && idle.length > 0 && (
                <p className="shame">
                    <strong>Skamvrån</strong>
                    {idle.map((c) => (
                        <span key={c.name}>
                            <Logo src={c.logo} />
                            {c.name}
                        </span>
                    ))}
                </p>
            )}
        </section>
    );
}
