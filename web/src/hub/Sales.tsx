// The hub's sales list: every sale the board counts, newest first, for tonight, the last
// 30 days or dates picked here. Read from Zettle through the server, like the preview,
// for the board as it is being edited. Nothing is stored.

import { useMemo, useState } from "react";
import { salesKey } from "../../../server/presets.ts";
import type { BoardConfig, SalesList } from "../../../server/types.ts";
import { Segmented } from "../dev/controls.tsx";
import { daysAgo, isoDay as day, kr } from "../lib/format.ts";
import { usePosted } from "../lib/hooks.ts";

const PERIODS = [
    { value: "tonight", label: "Ikväll" },
    { value: "month", label: "30 dagar" },
    { value: "dates", label: "Välj datum" },
] as const;

type Period = (typeof PERIODS)[number]["value"];

const REFRESH_MS = 30_000;

/** "?from=…&to=…" for the period, or "" for the event window */
function rangeQuery(period: Period, from: string, to: string): string {
    if (period === "tonight") return "";
    const params = new URLSearchParams();
    if (period === "month") params.set("from", daysAgo(30));
    else {
        if (from) params.set("from", from);
        if (from && to) params.set("to", to);
    }
    return params.size ? `?${params}` : "";
}

/** The board's sales in a period, refetched when the board's products change and every 30 s */
function useSales(board: BoardConfig, query: string) {
    const { data: list, error, loading } = usePosted<SalesList>(`/api/hub/sales${query}`, () => board, `${salesKey(board)}|${query}`, {
        refreshMs: REFRESH_MS,
    });
    return { list, error, loading };
}

export function SalesPane({ board }: { board: BoardConfig }) {
    const [period, setPeriod] = useState<Period>("tonight");
    const [from, setFrom] = useState(daysAgo(7));
    const [to, setTo] = useState("");
    const [filter, setFilter] = useState("");
    const query = rangeQuery(period, from, to);
    const { list, error, loading } = useSales(board, query);

    const needle = filter.trim().toLowerCase();
    const shown = useMemo(
        () => (list && needle ? list.sales.filter((s) => s.name.toLowerCase().includes(needle) || s.row.toLowerCase().includes(needle)) : (list?.sales ?? [])),
        [list, needle],
    );
    // Over more than one day, each sale shows its date too
    const days = new Set(shown.map((s) => day(new Date(s.timestamp)))).size;
    const when = (timestamp: string) => {
        const date = new Date(timestamp);
        const time = date.toLocaleTimeString("sv-SE", { hour: "2-digit", minute: "2-digit" });
        return days > 1 ? `${date.toLocaleDateString("sv-SE", { day: "numeric", month: "short" })} ${time}` : time;
    };
    const sum = (key: "quantity" | "amount") => shown.reduce((total, s) => total + s[key], 0);

    return (
        <div className="hub-sales">
            <div className="hub-sales-bar">
                <Segmented items={PERIODS} value={period} onChange={setPeriod} />
                {period === "dates" && (
                    <span className="hub-sales-dates">
                        <input type="date" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} aria-label="Från" />
                        <span>–</span>
                        <input type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} aria-label="Till" />
                    </span>
                )}
                <input className="hub-sales-filter" type="search" placeholder="Sök namn eller rad" value={filter} onChange={(e) => setFilter(e.target.value)} />
            </div>

            {error && <div className="hub-notice bad">Kunde inte hämta köpen: {error}</div>}

            {board.productUuids.length === 0 && !board.allProducts ? (
                <p className="hub-empty">Välj produkter till tavlan så syns köpen av dem här.</p>
            ) : !list ? (
                <p className="hub-empty">Hämtar köpen från Zettle…</p>
            ) : (
                <>
                    <dl className="hub-sales-sums">
                        <div>
                            <dt>Köp</dt>
                            <dd>{shown.length.toLocaleString("sv-SE")}</dd>
                        </div>
                        <div>
                            <dt>Antal sålda</dt>
                            <dd>{sum("quantity").toLocaleString("sv-SE")} st</dd>
                        </div>
                        <div>
                            <dt>Summa</dt>
                            <dd>{kr(sum("amount"))}</dd>
                        </div>
                        <span className="hub-hint">{loading ? "Uppdaterar…" : needle ? `Av ${list.count} köp` : "Uppdateras var 30:e sekund"}</span>
                    </dl>

                    <div className="hub-table-wrap">
                        <table className="hub-table">
                            <thead>
                                <tr>
                                    <th>Tid</th>
                                    <th>Namn</th>
                                    <th>Rad</th>
                                    <th className="num">Antal</th>
                                    <th className="num">Belopp</th>
                                </tr>
                            </thead>
                            <tbody>
                                {shown.map((s) => (
                                    <tr key={s.id}>
                                        <td className="hub-muted">{when(s.timestamp)}</td>
                                        <td>{s.name || <span className="hub-muted">Inget namn</span>}</td>
                                        <td>{s.row}</td>
                                        <td className="num">{s.quantity}</td>
                                        <td className="num">{kr(s.amount)}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                        {shown.length === 0 && <p className="hub-empty">{needle ? `Inget köp matchar "${filter.trim()}".` : "Inga köp än under perioden."}</p>}
                        {list.truncated && !needle && <p className="hub-hint hub-sales-more">Visar de senaste {list.sales.length} av {list.count} köp.</p>}
                    </div>
                </>
            )}
        </div>
    );
}
