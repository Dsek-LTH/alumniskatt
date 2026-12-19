// The hub (/hub): set up the boards (title, Zettle products, texts, theme) and pick the
// one every screen on / shows. Three columns: the boards, the form for the one picked,
// and a preview that shows every change at once, before it is saved.

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { stripName } from "../../../server/names.ts";
import { BOARD_ID, NEW_BOARD, salesKey } from "../../../server/presets.ts";
import type { BoardConfig, GroupBy, Measure, HubProduct, HubResult, HubState, Leaderboard, SimulatedSale, Texts } from "../../../server/types.ts";
import type { HighlightFound, PreviewMessage } from "../components/Leaderboard.tsx";
import { Preview, SCREENS, Segmented } from "../dev/controls.tsx";
import { request as call } from "../lib/api.ts";
import { daysAgo, isoDay } from "../lib/format.ts";
import { usePosted } from "../lib/hooks.ts";
import { THEMES } from "../themes/index.ts";
import "./hub.css";
import { SalesPane } from "./Sales.tsx";

/** A board in the form. `savedId` is a saved board's id on the server, which the form may be renaming. */
type Draft = { board: BoardConfig; isNew: boolean; savedId?: string };

const savedDraft = (board: BoardConfig): Draft => ({ board, isNew: false, savedId: board.id });
/** The board's id on the server, or the one a new board will get */
const idOf = (draft: Draft) => draft.savedId ?? draft.board.id;
type Notice = { text: string; bad?: boolean };


/** "Cocktails på Hilda" → "cocktails-pa-hilda" */
function slug(title: string): string {
    return (
        title
            .normalize("NFD")
            .replace(/\p{Diacritic}/gu, "")
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, "-")
            .replace(/^-+|-+$/g, "")
            .slice(0, 30) || "tavla"
    );
}

function uniqueId(base: string, boards: BoardConfig[]): string {
    let id = base;
    for (let n = 2; boards.some((b) => b.id === id); n++) id = `${base}-${n}`;
    return id;
}

/** What stops the draft from being saved, per field */
function problems(draft: Draft, boards: BoardConfig[]): { title?: string; id?: string } {
    const { board } = draft;
    return {
        title: board.title.trim() ? undefined : "Tavlan behöver en rubrik",
        id: board.id === draft.savedId
            ? undefined
            : !BOARD_ID.test(board.id)
              ? "Bara små bokstäver a–z, siffror och bindestreck"
              : boards.some((b) => b.id === board.id)
                ? "Det finns redan en tavla med den adressen"
                : undefined,
    };
}

export default function Hub() {
    const [state, setState] = useState<HubState | null>(null);
    const [products, setProducts] = useState<HubProduct[] | null>(null);
    const [productsError, setProductsError] = useState<string | null>(null);
    const [draft, setDraft] = useState<Draft | null>(null);
    // A board picked while the current one has unsaved changes, waiting for a decision
    const [pending, setPending] = useState<Draft | null>(null);
    const [notice, setNotice] = useState<Notice | null>(null);
    const [busy, setBusy] = useState(false);
    const [highlight, setHighlight] = useState<Highlight>(null);
    const onVisible = (text: string, visible: boolean) => setHighlight((h) => (h && h.text === text ? { ...h, visible } : h));

    useEffect(() => {
        call<HubState>("GET", "/api/hub")
            .then((s) => {
                setState(s);
                const active = s.boards.find((b) => b.id === s.active);
                // With no boards yet, starts on a new one
                setDraft(active ? savedDraft(active) : { board: { ...NEW_BOARD, id: slug(NEW_BOARD.title) }, isNew: true });
            })
            .catch((e) => setNotice({ text: `Kunde inte nå servern: ${e.message}`, bad: true }));
        call<HubProduct[]>("GET", "/api/hub/products")
            .then(setProducts)
            .catch((e) => setProductsError(`Kunde inte hämta produkterna från Zettle: ${e.message}`));
    }, []);

    const saved = draft && state?.boards.find((b) => b.id === idOf(draft));
    const dirty = !!draft && (draft.isNew || JSON.stringify(saved) !== JSON.stringify(draft.board));
    const errors = draft && state ? problems(draft, state.boards) : {};
    const canSave = dirty && !busy && !errors.title && !errors.id;

    // The browser asks before leaving the page with unsaved changes
    useEffect(() => {
        if (!dirty) return;
        const warn = (e: BeforeUnloadEvent) => e.preventDefault();
        addEventListener("beforeunload", warn);
        return () => removeEventListener("beforeunload", warn);
    }, [dirty]);

    /** Opens `next` in the form, unless that would throw away unsaved changes */
    function open(next: Draft) {
        if (dirty && draft && idOf(next) !== idOf(draft)) {
            setPending(next);
            return;
        }
        setDraft(next);
        setPending(null);
        setNotice(null);
    }

    function startNew() {
        if (!state) return;
        open({ board: { ...NEW_BOARD, id: uniqueId(slug(NEW_BOARD.title), state.boards) }, isNew: true });
    }

    function duplicate() {
        if (!state || !draft) return;
        const { board } = draft;
        open({ board: { ...board, id: uniqueId(`${board.id}-kopia`, state.boards), title: `${board.title} (kopia)` }, isNew: true });
    }

    const update = (patch: Partial<BoardConfig>) => setDraft((d) => d && { ...d, board: { ...d.board, ...patch } });

    /** Runs a change on the server and shows how it went */
    async function run(action: () => Promise<HubResult>, done: string) {
        setBusy(true);
        try {
            const result = await action();
            setState({ active: result.active, boards: result.boards });
            setNotice(result.saved ? { text: done } : { text: `${done}, men bara tills servern startar om: ${result.error}`, bad: true });
            return result;
        } catch (e) {
            setNotice({ text: `Det gick inte: ${e instanceof Error ? e.message : String(e)}`, bad: true });
            return null;
        } finally {
            setBusy(false);
        }
    }

    async function save() {
        if (!draft || !canSave) return false;
        const { board } = draft;
        const renamed = !draft.isNew && board.id !== draft.savedId;
        const result = await run(
            () => call("PUT", `/api/hub/boards/${idOf(draft)}`, board),
            draft.isNew ? "Tavlan är skapad" : renamed ? `Sparat. Tavlan finns nu på /b/${board.id}` : "Sparat",
        );
        const stored = result?.boards.find((b) => b.id === board.id);
        if (stored) setDraft(savedDraft(stored));
        return !!stored;
    }

    async function activate() {
        if (!draft) return;
        await run(() => call("POST", "/api/hub/active", { id: idOf(draft) }), `Skärmarna visar nu ${draft.board.title}`);
    }

    async function remove() {
        if (!draft) return;
        const result = await run(() => call("DELETE", `/api/hub/boards/${idOf(draft)}`), `${draft.board.title} är borttagen`);
        const active = result?.boards.find((b) => b.id === result.active);
        if (active) setDraft(savedDraft(active));
    }

    // Cmd+S / Ctrl+S saves
    const saveRef = useRef(save);
    saveRef.current = save;
    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            if ((e.metaKey || e.ctrlKey) && e.key === "s") {
                e.preventDefault();
                void saveRef.current();
            }
        };
        addEventListener("keydown", onKey);
        return () => removeEventListener("keydown", onKey);
    }, []);

    return (
        <div className="hub">
            <BoardList
                state={state}
                current={draft}
                dirty={dirty}
                onOpen={(board) => open(savedDraft(board))}
                onNew={startNew}
            />

            <section className="hub-editor">
                {draft && state ? (
                    <>
                        <EditorBar
                            draft={draft}
                            dirty={dirty}
                            isActive={!draft.isNew && state.active === idOf(draft)}
                            canSave={canSave}
                            busy={busy}
                            onSave={save}
                            onActivate={activate}
                            onDuplicate={duplicate}
                            onRemove={remove}
                        />
                        <div className="hub-form">
                            {pending && (
                                <div className="hub-notice warn">
                                    <span>
                                        <b>{draft.board.title || "Tavlan"}</b> har osparade ändringar.
                                    </span>
                                    <span className="hub-notice-actions">
                                        <button
                                            className="primary"
                                            disabled={!canSave}
                                            onClick={async () => {
                                                if (await save()) open(pending);
                                            }}
                                        >
                                            Spara och byt
                                        </button>
                                        <button
                                            onClick={() => {
                                                setDraft(pending);
                                                setPending(null);
                                            }}
                                        >
                                            Släng ändringarna
                                        </button>
                                        <button className="quiet" onClick={() => setPending(null)}>
                                            Avbryt
                                        </button>
                                    </span>
                                </div>
                            )}
                            {notice && <div className={notice.bad ? "hub-notice bad" : "hub-notice ok"}>{notice.text}</div>}

                            <BoardForm
                                draft={draft}
                                boards={state.boards}
                                active={state.active}
                                errors={errors}
                                products={products}
                                productsError={productsError}
                                update={update}
                                highlight={highlight}
                                onHighlight={(text) => setHighlight(text && { text, visible: null })}
                            />
                        </div>
                    </>
                ) : (
                    <p className="hub-empty">{notice?.text ?? "Laddar…"}</p>
                )}
            </section>

            <PreviewPane draft={draft} products={products} highlight={highlight} onVisible={onVisible} />
        </div>
    );
}

/* ---------- the boards ---------- */

function BoardList({
    state,
    current,
    dirty,
    onOpen,
    onNew,
}: {
    state: HubState | null;
    current: Draft | null;
    dirty: boolean;
    onOpen: (board: BoardConfig) => void;
    onNew: () => void;
}) {
    return (
        <nav className="hub-boards">
            <header>
                <h1>Tavlor</h1>
                <button className="quiet icon" title="Ny tavla" aria-label="Ny tavla" onClick={onNew}>
                    <Icon name="plus" />
                </button>
            </header>
            <ul>
                {current?.isNew && (
                    <li>
                        <button className="hub-board" aria-current>
                            <span className="hub-board-title">{current.board.title || "Ny tavla"}</span>
                            <span className="hub-board-meta">Inte skapad än</span>
                        </button>
                    </li>
                )}
                {state?.boards.map((b) => {
                    const isCurrent = !current?.isNew && current?.savedId === b.id;
                    return (
                        <li key={b.id}>
                            <button className="hub-board" aria-current={isCurrent || undefined} onClick={() => onOpen(b)}>
                                <span className="hub-board-title">
                                    {isCurrent ? current.board.title || b.title : b.title}
                                    {isCurrent && dirty && <i className="hub-dot" title="Osparade ändringar" />}
                                </span>
                                <span className="hub-board-meta">
                                    {b.allProducts
                                        ? "Alla produkter"
                                        : b.productUuids.length === 0
                                        ? "Inga produkter än"
                                        : b.productUuids.length === 1
                                          ? "1 produkt"
                                          : `${b.productUuids.length} produkter`}
                                    {" · "}
                                    {THEMES.find((t) => t.id === b.theme)?.label ?? b.theme}
                                </span>
                                {state.active === b.id && <span className="hub-live" title="På skärmarna">Live</span>}
                            </button>
                        </li>
                    );
                })}
            </ul>

        </nav>
    );
}

/* ---------- the bar above the form ---------- */

function EditorBar(props: {
    draft: Draft;
    dirty: boolean;
    isActive: boolean;
    canSave: boolean;
    busy: boolean;
    onSave: () => void;
    onActivate: () => void;
    onDuplicate: () => void;
    onRemove: () => void;
}) {
    const { draft, dirty, isActive, canSave, busy } = props;
    const [confirmDelete, setConfirmDelete] = useState(false);
    useEffect(() => setConfirmDelete(false), [idOf(draft)]);

    return (
        <header className="hub-bar">
            <div className="hub-bar-title">
                <h2>{draft.board.title || "Namnlös tavla"}</h2>
                <span className={dirty ? "hub-status unsaved" : "hub-status"}>
                    {draft.isNew ? "Ny, inte skapad än" : dirty ? "Osparade ändringar" : isActive ? "Sparad · på skärmarna" : "Sparad"}
                </span>
            </div>
            <div className="hub-bar-actions">
                {!draft.isNew && (
                    <>
                        <details className="hub-more" onToggle={(e) => !e.currentTarget.open && setConfirmDelete(false)}>
                            <summary title="Mer" aria-label="Mer">
                                <Icon name="more" />
                            </summary>
                            <div className="hub-menu">
                                <button className="quiet" disabled={busy} onClick={props.onDuplicate}>
                                    Duplicera tavlan
                                </button>
                                {confirmDelete ? (
                                    <button className="danger" disabled={busy} onClick={props.onRemove}>
                                        Ja, ta bort den
                                    </button>
                                ) : (
                                    <button className="quiet" disabled={busy || isActive} onClick={() => setConfirmDelete(true)}>
                                        Ta bort tavlan
                                    </button>
                                )}
                                {isActive && <span className="hub-hint">Tavlan på skärmarna kan inte tas bort. Visa en annan först.</span>}
                            </div>
                        </details>
                        <button
                            disabled={busy || isActive || dirty}
                            title={dirty ? "Spara först" : undefined}
                            onClick={props.onActivate}
                        >
                            {isActive ? "På skärmarna" : "Visa på skärmarna"}
                        </button>
                    </>
                )}
                <button className="primary" disabled={!canSave} onClick={props.onSave} title="⌘S">
                    {draft.isNew ? "Skapa tavla" : "Spara"}
                </button>
            </div>
        </header>
    );
}

/* ---------- the form ---------- */

/**
 * The title, and under it the address, /b/<id>. The address follows the title until it
 * is changed by hand; a saved board's only does if it still matches its title.
 */
function AboutCard({ draft, boards, active, errors, update }: {
    draft: Draft;
    boards: BoardConfig[];
    active: string | null;
    errors: { title?: string; id?: string };
    update: (patch: Partial<BoardConfig>) => void;
}) {
    const { board, isNew } = draft;
    const others = boards.filter((b) => b.id !== draft.savedId);
    const fromTitle = (title: string) => uniqueId(slug(title), others);
    const [follows, setFollows] = useState(isNew || board.id === fromTitle(board.title));
    const [editing, setEditing] = useState(false);
    const moving = !isNew && board.id !== draft.savedId;

    return (
        <Card title="Om tavlan">
            <Field label="Rubrik" error={errors.title} group>
                <input
                    value={board.title}
                    aria-label="Rubrik"
                    onChange={(e) => update(follows ? { title: e.target.value, id: fromTitle(e.target.value) } : { title: e.target.value })}
                />
                {editing ? (
                    <div className="hub-address">
                        <span>/b/</span>
                        <input
                            autoFocus
                            value={board.id}
                            aria-label="Adress"
                            onChange={(e) => {
                                setFollows(false);
                                update({ id: e.target.value.toLowerCase() });
                            }}
                            onKeyDown={(e) => e.key === "Enter" && !errors.id && setEditing(false)}
                        />
                        <button type="button" disabled={!!errors.id} onClick={() => setEditing(false)}>
                            Klar
                        </button>
                    </div>
                ) : (
                    <span className="hub-address-line">
                        <span>
                            /b/<b>{board.id}</b>
                        </span>
                        <button type="button" className="quiet" onClick={() => setEditing(true)}>
                            Ändra
                        </button>
                        {!isNew && !moving && (
                            <a href={`/b/${draft.savedId}`} target="_blank" title={`Öppna /b/${draft.savedId}`} aria-label="Öppna tavlan">
                                <Icon name="external" />
                            </a>
                        )}
                    </span>
                )}
                {errors.id ? (
                    <span className="hub-error">{errors.id}</span>
                ) : moving ? (
                    <span className="hub-hint hub-not-shown">
                        När du sparar flyttar tavlan hit, och /b/{draft.savedId} slutar fungera. Skärmar som visar den gamla adressen behöver den nya.
                    </span>
                ) : null}
                <MoreUrls draft={draft} onScreens={!isNew && draft.savedId === active} />
            </Field>
        </Card>
    );
}

/** The board's other addresses, folded away under the address: its views, and the options they take */
function MoreUrls({ draft, onScreens }: { draft: Draft; onScreens: boolean }) {
    const { board, isNew } = draft;
    // The saved address until a new one is saved: that is the one that works now
    const base = `/b/${isNew ? board.id : draft.savedId}`;
    const today = isoDay();
    const link = (path: string, label: string) =>
        isNew ? (
            <code key={path}>{label}</code>
        ) : (
            <a key={path} href={path} target="_blank">
                <code>{label}</code>
            </a>
        );
    return (
        <details className="hub-more-urls">
            <summary>Fler adresser</summary>
            <table>
                <tbody>
                    <tr>
                        <th colSpan={2}>Vyer</th>
                    </tr>
                    {[
                        ...(onScreens ? [["/", "/", "Skärmarnas tavla"]] : []),
                        [base, base, "Topplistan och givarna"],
                        [`${base}/committees`, "/committees", "Bara topplistan"],
                        [`${base}/donors`, "/donors", "Bara givarna"],
                        [`${base}/rotate`, "/rotate", "Växlar mellan dem var 20:e s"],
                    ].map(([path, label, text]) => (
                        <tr key={path}>
                            <td>{link(path!, label!)}</td>
                            <td>{text}</td>
                        </tr>
                    ))}
                    <tr>
                        <th colSpan={2}>Val, läggs till efter adressen</th>
                    </tr>
                    {[
                        ["?theme=light", "Alltid ljus"],
                        ["?theme=dark", "Alltid mörk"],
                        [`?from=${today}`, "Köp från ett datum"],
                        [`&to=${today}`, "… till ett datum"],
                        ["?interval=10", "Sekunder mellan vyerna på /rotate"],
                    ].map(([option, text]) => (
                        <tr key={option}>
                            <td>
                                <code>{option}</code>
                            </td>
                            <td>{text}</td>
                        </tr>
                    ))}
                </tbody>
            </table>
            <p className="hub-hint">Flera val läggs ihop med &amp;, t.ex. {base}/committees?theme=dark&amp;from={today}</p>
            {isNew && <p className="hub-hint">Fungerar när tavlan är sparad.</p>}
        </details>
    );
}

function BoardForm({
    draft,
    boards,
    active,
    errors,
    products,
    productsError,
    update,
    highlight,
    onHighlight,
}: {
    draft: Draft;
    boards: BoardConfig[];
    active: string | null;
    errors: { title?: string; id?: string };
    products: HubProduct[] | null;
    productsError: string | null;
    update: (patch: Partial<BoardConfig>) => void;
    highlight: Highlight;
    onHighlight: (text: keyof Texts | null) => void;
}) {
    const { board } = draft;
    const chosen = useMemo(() => chosenProducts(board, products), [board.productUuids, products]);
    const counted = board.allProducts ? (products ?? []) : chosen;

    return (
        <>
            <AboutCard key={idOf(draft)} draft={draft} boards={boards} active={active} errors={errors} update={update} />

            <Card title="Tema">
                <div className="hub-themes" role="radiogroup">
                    {THEMES.map((t) => (
                        <button
                            key={t.id}
                            role="radio"
                            aria-checked={board.theme === t.id}
                            className="hub-theme"
                            onClick={() => update({ theme: t.id })}
                        >
                            <span className="hub-swatch">
                                {t.swatch.map((c) => (
                                    <i key={c} style={{ background: c }} />
                                ))}
                            </span>
                            <b>{t.label}</b>
                        </button>
                    ))}
                </div>
            </Card>

            <Card title="Vad räknas">
                <div className="hub-choices">
                    <Choice
                        checked={!board.allProducts}
                        onClick={() => update({ allProducts: false })}
                        title="Valda produkter"
                    />
                    <Choice
                        checked={board.allProducts}
                        onClick={() => update({ allProducts: true })}
                        title="Alla produkter"
                    />
                </div>

                {board.allProducts ? (
                    productsError && <div className="hub-notice bad">{productsError}</div>
                ) : (
                    <ProductPicker
                        products={products}
                        error={productsError}
                        chosen={chosen}
                        onChange={(productUuids) => update({ productUuids })}
                    />
                )}

                <label className="hub-check">
                    <input
                        type="checkbox"
                        checked={board.groupBy === "variant"}
                        onChange={(e) => update({ groupBy: (e.target.checked ? "variant" : "product") as GroupBy })}
                    />
                    <b>Dela upp i varianter</b>
                </label>

                <PrefixField board={board} chosen={counted} update={update} />
            </Card>

            <Card title="Kronor och antal">
                <Field label="Rangordna efter" group>
                    <div className="hub-choices">
                        <Choice
                            checked={board.rankBy === "amount"}
                            onClick={() => update({ rankBy: "amount" as Measure })}
                            title="Kronor"
                        />
                        <Choice
                            checked={board.rankBy === "quantity"}
                            onClick={() => update({ rankBy: "quantity" as Measure })}
                            title="Antal sålda"
                        />
                    </div>
                </Field>
                <Field label="Visa på tavlan" group>
                    <div className="hub-choices three">
                        <Choice checked={board.show === "both"} onClick={() => update({ show: "both" })} title="Båda" text={bothText(board.rankBy)} />
                        <Choice checked={board.show === "amount"} onClick={() => update({ show: "amount" })} title="Bara kronor" text="1 234 kr" />
                        <Choice checked={board.show === "quantity"} onClick={() => update({ show: "quantity" })} title="Bara antal" text="45 st" />
                    </div>
                </Field>
            </Card>

            <TextsCard board={board} update={update} highlight={highlight} onHighlight={onHighlight} />
        </>
    );
}

function Card({ title, lead, children }: { title: string; lead?: string; children: ReactNode }) {
    return (
        <section className="hub-card">
            <header>
                <h3>{title}</h3>
                {lead && <p className="hub-lead">{lead}</p>}
            </header>
            {children}
        </section>
    );
}

/**
 * A labelled input. `group` is for several controls in one field, such as two choices:
 * a <label> would hand every click on its text to the first of them.
 */
function Field({ label, hint, error, group, children }: { label: string; hint?: ReactNode; error?: string; group?: boolean; children: ReactNode }) {
    const Tag = group ? "div" : "label";
    return (
        <Tag className={error ? "hub-field invalid" : "hub-field"} role={group ? "group" : undefined}>
            <span className="hub-label">{label}</span>
            {children}
            {error ? <span className="hub-error">{error}</span> : hint && <span className="hub-hint">{hint}</span>}
        </Tag>
    );
}

/** The "both" option, with the one the board ranks by first, as the screens show it */
const bothText = (rankBy: Measure) => (rankBy === "amount" ? "1 234 kr + 45 st" : "45 st + 1 234 kr");

function Choice({ checked, onClick, title, text }: { checked: boolean; onClick: () => void; title: string; text?: string }) {
    return (
        <button type="button" role="radio" aria-checked={checked} className="hub-choice" onClick={onClick}>
            <i className="hub-radio" aria-hidden />
            <b>{title}</b>
            {text && <span>{text}</span>}
        </button>
    );
}

/* ---------- products ---------- */

const MAX_RESULTS = 60;

function ProductPicker({
    products,
    error,
    chosen,
    onChange,
}: {
    products: HubProduct[] | null;
    error: string | null;
    chosen: HubProduct[];
    onChange: (uuids: string[]) => void;
}) {
    const [search, setSearch] = useState("");
    const [open, setOpen] = useState(false);
    const chosenIds = new Set(chosen.map((p) => p.uuid));
    const query = search.trim().toLowerCase();
    const matches = useMemo(
        () =>
            query
                ? (products ?? []).filter(
                      (p) => !chosenIds.has(p.uuid) && (p.name.toLowerCase().includes(query) || p.variants.some((v) => v.toLowerCase().includes(query))),
                  )
                : [],
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [products, query, chosen],
    );

    // Adding clears the search, ready for the next one
    const add = (uuids: string[]) => {
        onChange([...chosen.map((p) => p.uuid), ...uuids]);
        setSearch("");
    };
    const remove = (uuid: string) => onChange(chosen.filter((p) => p.uuid !== uuid).map((p) => p.uuid));

    return (
        <div className="hub-products">
            {error && <div className="hub-notice bad">{error}</div>}

            {chosen.length > 0 ? (
                <ul className="hub-chosen">
                    {chosen.map((p) => (
                        <li key={p.uuid}>
                            <Thumb src={p.image} />
                            <span>
                                {p.name || (products ? "Finns inte längre i Zettle" : "Hämtar…")}
                                {p.variants.length > 0 && <small>{p.variants.length} varianter</small>}
                            </span>
                            <button type="button" className="quiet icon" title="Ta bort" aria-label={`Ta bort ${p.name}`} onClick={() => remove(p.uuid)}>
                                <Icon name="x" />
                            </button>
                        </li>
                    ))}
                </ul>
            ) : (
                <p className="hub-hint">Inga produkter valda än. Sök nedan och lägg till.</p>
            )}

            <div
                className="hub-search"
                // Closes when focus leaves the search and its list, and on Escape
                onFocus={() => setOpen(true)}
                onBlur={(e) => {
                    if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false);
                }}
                onKeyDown={(e) => {
                    if (e.key === "Escape") setOpen(false);
                }}
            >
                <input
                    type="search"
                    placeholder={products ? `Sök bland ${products.length} produkter, t.ex. "drink"` : "Hämtar produkter från Zettle…"}
                    value={search}
                    onChange={(e) => {
                        setSearch(e.target.value);
                        setOpen(true);
                    }}
                />
                {matches.length > 1 && (
                    <button type="button" onClick={() => add(matches.map((p) => p.uuid))}>
                        Lägg till alla {matches.length}
                    </button>
                )}

                {open && query && (
                    // Keeps focus in the search while clicking, so the list stays open in Safari too
                    <ul className="hub-results" onMouseDown={(e) => e.preventDefault()}>
                        {matches.slice(0, MAX_RESULTS).map((p) => (
                            <li key={p.uuid}>
                                <button type="button" onClick={() => add([p.uuid])}>
                                    <Thumb src={p.image} />
                                    <span>
                                        {p.name}
                                        {p.variants.length > 0 && <small>{p.variants.join(", ")}</small>}
                                    </span>
                                    <Icon name="plus" />
                                </button>
                            </li>
                        ))}
                        {matches.length === 0 && <li className="hub-hint">Inget matchar "{search.trim()}".</li>}
                        {matches.length > MAX_RESULTS && <li className="hub-hint">… och {matches.length - MAX_RESULTS} till. Skriv mer för att hitta rätt.</li>}
                    </ul>
                )}
            </div>
        </div>
    );
}

const ICONS = {
    x: "M4 4l8 8M12 4l-8 8",
    plus: "M8 3v10M3 8h10",
    external: "M6 3H3.5v9.5H13V10M9 3h4v4M13 3L7.5 8.5",
    more: "M3.5 8h.01M8 8h.01M12.5 8h.01",
    moon: "M13 9.5A5.5 5.5 0 1 1 6.5 3a4.5 4.5 0 0 0 6.5 6.5z",
    sun: "M8 5.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zM8 1.5v1.5M8 13v1.5M1.5 8H3M13 8h1.5M3.4 3.4l1 1M11.6 11.6l1 1M3.4 12.6l1-1M11.6 4.4l1-1",
    screen: "M2 3.5h12v8H2zM6 14h4M8 11.5V14",
};

/** A 16px line icon in the text colour */
function Icon({ name }: { name: keyof typeof ICONS }) {
    return (
        <svg className="hub-icon" viewBox="0 0 16 16" aria-hidden>
            <path d={ICONS[name]} />
        </svg>
    );
}

/** The product's picture from Zettle, or an empty square */
function Thumb({ src }: { src?: string }) {
    return src ? <img className="hub-thumb" src={src} alt="" loading="lazy" /> : <span className="hub-thumb" aria-hidden />;
}

/** The board's picked products, in order; one Zettle no longer has (or not yet loaded) has no name */
function chosenProducts(board: BoardConfig, products: HubProduct[] | null): HubProduct[] {
    return board.productUuids.map((uuid) => products?.find((p) => p.uuid === uuid) ?? { uuid, name: "", variants: [] });
}

/** What the board counts: its picked products, or with "Alla produkter" the whole library */
const countedProducts = (board: BoardConfig, products: HubProduct[] | null) =>
    board.allProducts ? (products ?? []) : chosenProducts(board, products);

/** The names the board's rows will get, as the poller works them out */
function rowNames(board: BoardConfig, chosen: HubProduct[]): string[] {
    const names =
        board.groupBy === "product"
            ? chosen.map((p) => p.name)
            : chosen.flatMap((p) => (p.variants.length > 0 ? p.variants : [p.name]));
    return names.filter(Boolean).map((n) => stripName(n, board.stripPrefixes));
}

/** The start every name shares, up to a dash, e.g. "s0 - Drink -" for "s0 - Drink - Mojito" and "s0 - Drink - Negroni" */
function sharedPrefix(names: string[]): string | null {
    if (names.length < 2) return null;
    let prefix = names[0]!;
    for (const n of names) while (!n.toLowerCase().startsWith(prefix.toLowerCase())) prefix = prefix.slice(0, -1);
    const cut = prefix.lastIndexOf("-");
    const result = cut > 0 ? prefix.slice(0, cut + 1).trim() : "";
    return result.length >= 2 ? result : null;
}

function PrefixField({ board, chosen, update }: { board: BoardConfig; chosen: HubProduct[]; update: (p: Partial<BoardConfig>) => void }) {
    const rows = rowNames(board, chosen);
    const suggestion = sharedPrefix(rows);

    const [typed, setTyped] = useState("");
    const prefixes = board.stripPrefixes.filter(Boolean);
    const set = (next: string[]) => update({ stripPrefixes: next });
    const add = (prefix: string) => {
        const p = prefix.trim();
        if (p && !prefixes.some((q) => q.toLowerCase() === p.toLowerCase())) set([...prefixes, p]);
        setTyped("");
    };

    return (
        <Field
            group
            label="Ta bort i början av namnen"
        >
            <div className="hub-tags">
                {prefixes.map((p) => (
                    <span key={p} className="hub-tag">
                        {p}
                        <button type="button" title={`Sluta ta bort "${p}"`} aria-label={`Ta bort ${p}`} onClick={() => set(prefixes.filter((q) => q !== p))}>
                            <Icon name="x" />
                        </button>
                    </span>
                ))}
                <input
                    placeholder={prefixes.length ? "Lägg till…" : "s0 - Drink -"}
                    value={typed}
                    onChange={(e) => setTyped(e.target.value)}
                    onBlur={() => add(typed)}
                    onKeyDown={(e) => {
                        if (e.key === "Enter") {
                            e.preventDefault();
                            add(typed);
                        } else if (e.key === "Backspace" && !typed && prefixes.length) {
                            set(prefixes.slice(0, -1));
                        }
                    }}
                />
            </div>
            {suggestion && (
                <button
                    type="button"
                    className="hub-suggest"
                    onClick={() => add(suggestion)}
                >
                    Alla namn börjar med "{suggestion}". Ta bort det?
                </button>
            )}
        </Field>
    );
}

/* ---------- texts ---------- */

/** The text being edited, and whether the preview shows it right now (null: not known yet) */
export type Highlight = { text: keyof Texts; visible: boolean | null } | null;

type TextRow = { label: string; keys: (keyof Texts)[]; when: string; hint?: string; long?: boolean };

/** The board's texts, by where they sit. `when` says when a text shows, for one the preview doesn't show now. */
const TEXT_GROUPS: { title: string; rows: TextRow[] }[] = [
    {
        title: "Överst",
        rows: [
            { label: "Ovanför summan", keys: ["totalLabel"], when: "Står ovanför summan." },
            { label: "Ordet för antal", keys: ["countOne", "countMany"], when: "Syns när tavlan visar antal sålda." },
        ],
    },
    {
        title: "Topplistan",
        rows: [
            { label: "Rubrik", keys: ["groupHeading"], when: "Syns i vyerna Båda och Topplistan." },
            { label: "Innan första köpet", keys: ["groupEmpty"], when: 'Syns under "Vem tar ledningen?" tills någon köpt.' },
        ],
    },
    {
        title: "Givartavlan",
        rows: [
            { label: "Rubrik", keys: ["donorHeading"], when: "Syns i vyerna Båda och Givare." },
            { label: "Under namnet", keys: ["favourite"], when: "Syns under givarnas namn, när någon köpt med namn.", hint: "{mål} blir det givaren köpt mest av." },
            { label: "Innan första köpet", keys: ["donorEmpty"], when: "Syns tills någon köpt med namn." },
        ],
    },
    {
        title: "När någon köper",
        rows: [
            { label: "Banderoll", keys: ["newItem"], when: "Syns en stund efter varje köp. Prova Simulera." },
            {
                label: "Raden om köpet",
                keys: ["donation"],
                when: "Syns efter varje köp och i raden längst ner. Prova Simulera.",
                hint: 'Efter köparens namn. {belopp} blir summan, {antal} hur många och {mål} det som köptes.',
            },
            { label: "Innan första köpet", keys: ["tickerEmpty"], when: "Rullar längst ner tills någon köpt." },
        ],
    },
    {
        title: "Längst ner",
        rows: [{ label: "Så köper man", keys: ["steps"], when: "Står längst ner.", hint: "Ett steg per rad.", long: true }],
    },
];

function TextsCard({ board, update, highlight, onHighlight }: {
    board: BoardConfig;
    update: (p: Partial<BoardConfig>) => void;
    highlight: Highlight;
    onHighlight: (text: keyof Texts | null) => void;
}) {
    const setText = (key: keyof Texts, value: string) => update({ texts: { ...board.texts, [key]: value } });
    const input = (key: keyof Texts, long?: boolean, prefix?: string) => {
        const props = {
            value: board.texts[key],
            onChange: (e: { target: { value: string } }) => setText(key, e.target.value),
            onFocus: () => onHighlight(key),
            onBlur: () => onHighlight(null),
            "aria-label": prefix,
        };
        if (long) return <textarea key={key} rows={Math.max(2, board.texts[key].split("\n").length)} {...props} />;
        return prefix ? (
            <span key={key} className="hub-affix">
                <span>{prefix}</span>
                <input {...props} />
            </span>
        ) : (
            <input key={key} {...props} />
        );
    };

    return (
        <Card title="Texter" lead="**så här** blir fetstil.">
            {TEXT_GROUPS.map((group) => (
                <div key={group.title} className="hub-text-group">
                    <h4>{group.title}</h4>
                    {group.rows.map((row) => {
                        const focused = highlight && row.keys.includes(highlight.text);
                        return (
                            <div key={row.label} className={focused ? "hub-text-row focused" : "hub-text-row"}>
                                <span className="hub-text-label">{row.label}</span>
                                <div className="hub-text-input">
                                    {row.keys.length === 2 ? (
                                        <div className="hub-pair">
                                            {input(row.keys[0]!, false, "1")}
                                            {input(row.keys[1]!, false, "2+")}
                                        </div>
                                    ) : (
                                        input(row.keys[0]!, row.long)
                                    )}
                                    {focused && highlight.visible === false ? (
                                        <span className="hub-hint hub-not-shown">Syns inte i förhandsvisningen just nu. {row.when}</span>
                                    ) : (
                                        row.hint && <span className="hub-hint">{row.hint}</span>
                                    )}
                                </div>
                            </div>
                        );
                    })}
                </div>
            ))}
        </Card>
    );
}

/* ---------- the preview ---------- */

const TABS = [
    { value: "preview", label: "Förhandsvisning" },
    { value: "sales", label: "Försäljning" },
] as const;

const VIEWS = [
    { value: "", label: "Båda" },
    { value: "committees", label: "Topplistan" },
    { value: "donors", label: "Givare" },
];
const DATA = [
    { value: "tonight", label: "Ikväll" },
    { value: "month", label: "30 dagar" },
    { value: "sim", label: "Simulera" },
] as const;
const LIGHT = [
    { value: "dark", label: "Kväll" },
    { value: "light", label: "Dag" },
];

type DataSource = (typeof DATA)[number]["value"];

function previewUrl(view: string, data: DataSource, light: string): string {
    const params = new URLSearchParams({ theme: light });
    if (data === "sim") params.set("sim", "1");
    if (data === "month") params.set("from", daysAgo(30));
    return `/preview${view ? `/${view}` : ""}?${params}`;
}

function PreviewPane({ draft, products, highlight, onVisible }: {
    draft: Draft | null;
    products: HubProduct[] | null;
    highlight: Highlight;
    onVisible: (text: string, visible: boolean) => void;
}) {
    const [tab, setTab] = useState<(typeof TABS)[number]["value"]>("preview");
    const [view, setView] = useState("");
    const [data, setData] = useState<DataSource>("tonight");
    const [light, setLight] = useState("dark");
    const [screen, setScreen] = useState<readonly [number, number]>(SCREENS[0].value);
    const frame = useRef<HTMLIFrameElement>(null);
    const board = draft?.board ?? null;
    const simulation = useSimulation(data === "sim" ? board : null);

    // Sends the draft, the simulated board and the text being edited (outlined on the
    // preview) on every change, and again when the preview (re)loads
    const text = highlight?.text ?? null;
    const latest = useRef({ board, simulated: simulation.data, text });
    latest.current = { board, simulated: simulation.data, text };
    const post = () => {
        const send = (message: PreviewMessage) => frame.current?.contentWindow?.postMessage(message, location.origin);
        const { board, simulated, text } = latest.current;
        if (board) send({ type: "hub-preview", board });
        if (simulated) send({ type: "hub-preview-sim", data: simulated });
        send({ type: "hub-highlight", text });
    };
    useEffect(post, [board, simulation.data, text]);
    const visibleRef = useRef(onVisible);
    visibleRef.current = onVisible;
    useEffect(() => {
        const onMessage = (e: MessageEvent) => {
            if (e.origin !== location.origin) return;
            if (e.data?.type === "hub-preview-ready") post();
            const found = e.data as HighlightFound;
            if (found?.type === "hub-highlight-found") visibleRef.current(found.text, found.found);
        };
        addEventListener("message", onMessage);
        return () => removeEventListener("message", onMessage);
    }, []);

    const url = previewUrl(view, data, light);
    const savedUrl = draft && !draft.isNew ? `/b/${draft.savedId}${view ? `/${view}` : ""}` : null;

    const tabs = (
        <div className="hub-tabs" role="tablist">
            {TABS.map((t) => (
                <button key={t.value} role="tab" aria-selected={tab === t.value} onClick={() => setTab(t.value)}>
                    {t.label}
                </button>
            ))}
        </div>
    );

    if (tab === "sales") {
        return (
            <section className="hub-preview">
                {tabs}
                {board ? <SalesPane board={board} /> : <p className="hub-empty">Välj en tavla.</p>}
            </section>
        );
    }

    return (
        <section className="hub-preview">
            {tabs}
            <div className="hub-preview-bar">
                <div className="hub-tool" title="Vad tavlan visar">
                    <Segmented items={VIEWS} value={view} onChange={setView} />
                </div>
                <div className="hub-tool" title="Vilka köp förhandsvisningen visar">
                    <Segmented items={DATA} value={data} onChange={setData} />
                </div>
                <div className="hub-tool-end">
                    <div className="segmented icons" role="group" aria-label="Ljus">
                        {LIGHT.map((l) => (
                            <button key={l.value} aria-pressed={light === l.value} title={l.label} aria-label={l.label} onClick={() => setLight(l.value)}>
                                <Icon name={l.value === "dark" ? "moon" : "sun"} />
                            </button>
                        ))}
                    </div>
                    <label className="hub-select" title={`Skärmens storlek: ${screen[0]}×${screen[1]}`}>
                        <Icon name="screen" />
                        <select
                            value={SCREENS.findIndex((s) => s.value === screen)}
                            onChange={(e) => setScreen(SCREENS[Number(e.target.value)]!.value)}
                            aria-label="Skärm"
                        >
                            {SCREENS.map((s, i) => (
                                <option key={s.label} value={i} title={`${s.value[0]}×${s.value[1]}`}>
                                    {s.label}
                                </option>
                            ))}
                        </select>
                    </label>
                </div>
            </div>
            {board && data === "sim" && <SimulationBar board={board} products={products} simulation={simulation} />}
            {board ? (
                <Preview
                    url={url}
                    size={screen}
                    frameRef={frame}
                    bar={
                        <p className="hub-preview-note">
                            {data === "sim"
                                ? "Påhittade köp som du lägger till här. Inget skickas till Zettle."
                                : data === "month"
                                  ? "Riktiga köp de senaste 30 dagarna."
                                  : "Riktiga köp ikväll."}{" "}
                            Visar ändringarna innan de är sparade.
                            {savedUrl && (
                                <a href={savedUrl} target="_blank">
                                    Öppna sparade tavlan
                                    <Icon name="external" />
                                </a>
                            )}
                        </p>
                    }
                />
            ) : (
                <p className="hub-empty">Välj en tavla.</p>
            )}
        </section>
    );
}

/* ---------- simulated sales ---------- */

const SIM_NAMES = ["Kalle Anka", "Kajsa Anka", "Musse Pigg", "Mimmi Pigg", "Långben", "Joakim von Anka", "Klarabella", "Knatte", ""];

type Simulation = ReturnType<typeof useSimulation>;

/**
 * Sales made up in the hub, and the board on them as the server works it out. They
 * start over when the board's rows change, e.g. other products.
 */
function useSimulation(board: BoardConfig | null) {
    const [sales, setSales] = useState<SimulatedSale[]>([]);
    // Counts every change of the sales, so each one is sent
    const [version, setVersion] = useState(0);
    const rows = board && `${board.id}|${salesKey(board)}`;
    const change = (next: (s: SimulatedSale[]) => SimulatedSale[]) => {
        setSales(next);
        setVersion((v) => v + 1);
    };
    useEffect(() => change(() => []), [rows]);
    const { data, error } = usePosted<Leaderboard>(board && "/api/hub/simulate", () => ({ board, sales }), `${rows}|${board?.rankBy}|${version}`);

    return {
        sales,
        data,
        error,
        add: (...more: SimulatedSale[]) => change((s) => [...s, ...more]),
        reset: () => change(() => []),
    };
}

function SimulationBar({ board, products, simulation }: { board: BoardConfig; products: HubProduct[] | null; simulation: Simulation }) {
    const rows = [...new Set(rowNames(board, countedProducts(board, products)))];
    const [row, setRow] = useState("");
    const [name, setName] = useState("");
    const [amount, setAmount] = useState(board.groupBy === "product" ? 50 : 15);
    const picked = rows.includes(row) ? row : (rows[0] ?? "");
    const total = simulation.sales.reduce((sum, s) => sum + s.amountKr, 0);

    const sale = (r: string, n: string, kr: number): SimulatedSale => ({ row: r, name: n, amountKr: kr, at: new Date().toISOString() });
    const pick = <T,>(items: T[]) => items[Math.floor(Math.random() * items.length)]!;
    const random = () => {
        // A little apart in time, so they show up in order in "Senaste"
        const now = Date.now();
        simulation.add(
            ...Array.from({ length: 5 }, (_, i) => ({
                ...sale(pick(rows), pick(SIM_NAMES), pick([amount, amount, amount * 2, amount * 3])),
                at: new Date(now - (4 - i) * 1000).toISOString(),
            })),
        );
    };

    if (rows.length === 0) {
        return <div className="hub-sim hub-hint">Välj produkter till tavlan för att kunna simulera köp.</div>;
    }

    return (
        <form
            className="hub-sim"
            onSubmit={(e) => {
                e.preventDefault();
                if (amount > 0) simulation.add(sale(picked, name, amount));
            }}
        >
            <select value={picked} onChange={(e) => setRow(e.target.value)} aria-label="Rad">
                {rows.map((r) => (
                    <option key={r}>{r}</option>
                ))}
            </select>
            <input
                className="hub-sim-name"
                placeholder="Namn (valfritt)"
                value={name}
                onChange={(e) => setName(e.target.value)}
                aria-label="Namn"
            />
            <label className="hub-sim-amount">
                <input type="number" min={1} max={100000} value={amount} onChange={(e) => setAmount(Number(e.target.value))} />
                kr
            </label>
            <button type="submit" className="primary">
                Sälj
            </button>
            <button type="button" onClick={random}>
                Slumpa 5 köp
            </button>
            <button type="button" className="quiet" disabled={simulation.sales.length === 0} onClick={simulation.reset}>
                Börja om
            </button>
            <span className="hub-hint">
                {simulation.error
                    ? `Det gick inte: ${simulation.error}`
                    : simulation.sales.length === 0
                      ? "Inga köp än"
                      : `${simulation.sales.length} köp · ${total.toLocaleString("sv-SE")} kr`}
            </span>
        </form>
    );
}
