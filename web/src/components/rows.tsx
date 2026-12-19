import { motion } from "motion/react";
import type { Ref } from "react";
import type { Committee, Donor } from "../../../server/types.ts";
import { useBump, useClimb } from "../lib/hooks.ts";
import { useMeasure } from "../lib/measure.tsx";
import { BumpEffects, ClimbBadge, FavouriteLine, Logo, Rank } from "./ui.tsx";

// Rows slide to their new rank and fade in and out of the list. The ref is passed
// on so AnimatePresence's popLayout mode can lift a leaving row out of the layout.
export const rowMotion = {
    layout: "position",
    initial: { opacity: 0 },
    animate: { opacity: 1 },
    exit: { opacity: 0 },
    transition: { duration: 0.9, ease: [0.2, 0.8, 0.2, 1] },
} as const;

type CommitteeRowProps = { committee: Committee; rank: number; max: number; ref?: Ref<HTMLLIElement> };

export function CommitteeRow({ committee, rank, max, ref }: CommitteeRowProps) {
    const bump = useBump(committee.score);
    const climb = useClimb(rank);
    const measure = useMeasure();
    const extra = measure.extra(committee);

    return (
        <motion.li ref={ref} {...rowMotion} className={rank <= 3 ? "committee podium" : "committee"}>
            <BumpEffects bump={bump} />
            <ClimbBadge climb={climb} />
            <Rank n={rank} />
            <Logo src={committee.logo} />
            <span className="name">{committee.name}</span>
            <div className="bar-track">
                <div className="bar" style={{ width: `${(committee.score / max) * 100}%` }} />
            </div>
            <span className="money num">
                {measure.main(committee)}
                {extra && <small className="money-extra">{extra}</small>}
            </span>
        </motion.li>
    );
}

export function DonorRow({ donor, rank, ref }: { donor: Donor; rank: number; ref?: Ref<HTMLLIElement> }) {
    const bump = useBump(donor.score);
    const climb = useClimb(rank);
    const measure = useMeasure();

    return (
        <motion.li ref={ref} {...rowMotion} className={rank <= 3 ? "donor podium" : "donor"}>
            <BumpEffects bump={bump} />
            <ClimbBadge climb={climb} />
            <Rank n={rank} />
            <span className="name">
                {donor.name}
                <FavouriteLine donor={donor} />
            </span>
            <span className="money num">{measure.main(donor)}</span>
        </motion.li>
    );
}
