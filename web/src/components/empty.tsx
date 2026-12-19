import type { Committee } from "../../../server/types.ts";
import { Logo, Rank } from "./ui.tsx";

/** Stands in for the hero card until someone takes first place */
/** `text` is the board text `sub` comes from, for the hub's highlight */
export function EmptyHero({ title, sub, text }: { title: string; sub: string; text?: string }) {
    return (
        <div className="hero placeholder">
            <span className="monogram" aria-hidden>
                ?
            </span>
            <div>
                <div className="name">{title}</div>
                <span className="sub" data-text={text}>
                    {sub}
                </span>
            </div>
            <span className="money">Ledig!</span>
        </div>
    );
}

/** Up to this many contenders are shown as cards with big pictures, e.g. some drinks */
const FEW = 6;

/** Every committee lined up before the first donation */
export function Contenders({ committees }: { committees: Committee[] }) {
    return (
        <div className="contenders">
            <strong>I startblocken</strong>
            <ul data-fit-cut data-few={committees.length <= FEW || undefined}>
                {committees.map((c) => (
                    <li key={c.name}>
                        <Logo src={c.logo} />
                        <span>{c.name}</span>
                    </li>
                ))}
            </ul>
        </div>
    );
}

/** A faded row for a rank nobody holds yet */
export function GhostRow({ rank }: { rank: number }) {
    return (
        <li className="ghost" aria-hidden>
            <Rank n={rank} />
            <span className="ghost-line" />
            <span className="ghost-money">– kr</span>
        </li>
    );
}
