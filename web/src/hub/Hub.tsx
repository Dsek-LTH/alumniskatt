// The hub (/hub): set up the boards (title, Zettle products, texts, theme) and pick the
// one every screen on / shows. Three columns: the boards, the form for the one picked,
// and a preview that shows every change at once, before it is saved.

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { stripName } from "../../../server/names.ts";
import { PRESETS, type Preset } from "../../../server/presets.ts";
import type { BoardConfig, GroupBy, HubProduct, HubResult, HubState, Leaderboard, SimulatedSale, Texts } from "../../../server/types.ts";
import type { PreviewMessage } from "../components/Leaderboard.tsx";
import { Preview, SCREENS, Segmented } from "../dev/controls.tsx";
import { THEMES } from "../themes/index.ts";
import "./hub.css";

type Draft = { board: BoardConfig; isNew: boolean };
type Notice = { text: string; bad?: boolean };

const ID = /^[a-z0-9][a-z0-9-]{0,39}$/;

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
    const res = await fetch(path, {
        method,
        headers: body === undefined ? undefined : { "Content-Type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error((data as { error?: string }).error ?? `${res.status}`);
    return data as T;
}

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
    const { board, isNew } = draft;
    return {
        title: board.title.trim() ? undefined : "Tavlan behöver en rubrik",
        id: !isNew
            ? undefined
            : !ID.test(board.id)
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

    useEffect(() => {
        call<HubState>("GET", "/api/hub")
            .then((s) => {
                setState(s);
                const active = s.boards.find((b) => b.id === s.active);
                if (active) setDraft({ board: active, isNew: false });
            })
            .catch((e) => setNotice({ text: `Kunde inte nå servern: ${e.message}`, bad: true }));
        call<HubProduct[]>("GET", "/api/hub/products")
            .then(setProducts)
            .catch((e) => setProductsError(`Kunde inte hämta produkterna från Zettle: ${e.message}`));
    }, []);

    const saved = draft && state?.boards.find((b) => b.id === draft.board.id);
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
        if (dirty && draft && next.board.id !== draft.board.id) {
            setPending(next);
            return;
        }
        setDraft(next);
        setPending(null);
        setNotice(null);
    }

    function startNew(preset: Preset) {
        if (!state) return;
        open({ board: { id: uniqueId(slug(preset.title), state.boards), productUuids: [], ...preset }, isNew: true });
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
        const result = await run(() => call("PUT", `/api/hub/boards/${board.id}`, board), draft.isNew ? "Tavlan är skapad" : "Sparat");
        const stored = result?.boards.find((b) => b.id === board.id);
        if (stored) setDraft({ board: stored, isNew: false });
        return !!stored;
    }

    async function activate() {
        if (!draft) return;
        await run(() => call("POST", "/api/hub/active", { id: draft.board.id }), `Skärmarna visar nu ${draft.board.title}`);
    }

    async function remove() {
        if (!draft) return;
        const result = await run(() => call("DELETE", `/api/hub/boards/${draft.board.id}`), `${draft.board.title} är borttagen`);
        const active = result?.boards.find((b) => b.id === result.active);
        if (active) setDraft({ board: active, isNew: false });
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
                onOpen={(board) => open({ board, isNew: false })}
                onNew={startNew}
            />

            <section className="hub-editor">
                {draft && state ? (
                    <>
                        <EditorBar
                            draft={draft}
                            dirty={dirty}
                            isActive={!draft.isNew && state.active === draft.board.id}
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
                                errors={errors}
                                products={products}
                                productsError={productsError}
                                update={update}
                            />
                        </div>
                    </>
                ) : (
                    <p className="hub-empty">{notice?.text ?? "Laddar…"}</p>
                )}
            </section>

            <PreviewPane draft={draft} products={products} />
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
    onNew: (preset: Preset) => void;
}) {
    return (
        <nav className="hub-boards">
            <h1>Tavlor</h1>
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
                    const isCurrent = !current?.isNew && current?.board.id === b.id;
                    return (
                        <li key={b.id}>
                            <button className="hub-board" aria-current={isCurrent || undefined} onClick={() => onOpen(b)}>
                                <span className="hub-board-title">
                                    {isCurrent ? current.board.title || b.title : b.title}
                                    {isCurrent && dirty && <i className="hub-dot" title="Osparade ändringar" />}
                                </span>
                                <span className="hub-board-meta">
                                    {b.productUuids.length === 0
                                        ? "Inga produkter än"
                                        : b.productUuids.length === 1
                                          ? "1 produkt"
                                          : `${b.productUuids.length} produkter`}
                                    {" · "}
                                    {THEMES.find((t) => t.id === b.theme)?.label ?? b.theme}
                                </span>
                                {state.active === b.id && <span className="hub-live">På skärmarna</span>}
                            </button>
                        </li>
                    );
                })}
            </ul>

            <h2>Ny tavla</h2>
            <div className="hub-presets">
                {PRESETS.map((p) => (
                    <button key={p.label} onClick={() => onNew(p.preset)}>
                        <b>+ {p.label}</b>
                        <span>{p.preset.groupBy === "variant" ? "En rad per variant, t.ex. utskott" : "En rad per produkt, t.ex. drinkar"}</span>
                    </button>
                ))}
            </div>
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
    useEffect(() => setConfirmDelete(false), [draft.board.id]);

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
                            <summary title="Mer">⋯</summary>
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
                            {isActive ? "✓ På skärmarna" : "Visa på skärmarna"}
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

function BoardForm({
    draft,
    errors,
    products,
    productsError,
    update,
}: {
    draft: Draft;
    errors: { title?: string; id?: string };
    products: HubProduct[] | null;
    productsError: string | null;
    update: (patch: Partial<BoardConfig>) => void;
}) {
    const { board, isNew } = draft;
    const chosen = useMemo(
        () => board.productUuids.map((uuid) => products?.find((p) => p.uuid === uuid) ?? { uuid, name: "", variants: [] }),
        [board.productUuids, products],
    );

    return (
        <>
            <Card title="Om tavlan">
                <Field label="Rubrik" hint="Står överst på skärmarna och i flikens titel." error={errors.title}>
                    <input value={board.title} onChange={(e) => update({ title: e.target.value })} />
                </Field>
                <Field
                    group={!isNew}
                    label="Adress"
                    hint={isNew ? "Där tavlan alltid finns, även när den inte visas på skärmarna. Kan inte ändras senare." : "Tavlan finns alltid här, även när den inte visas på skärmarna."}
                    error={errors.id}
                >
                    <div className="hub-address">
                        <span>/b/</span>
                        {isNew ? (
                            <input value={board.id} onChange={(e) => update({ id: e.target.value.toLowerCase() })} />
                        ) : (
                            <a href={`/b/${board.id}`} target="_blank">
                                {board.id} ↗
                            </a>
                        )}
                    </div>
                </Field>
            </Card>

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
                            <span>{t.description}</span>
                        </button>
                    ))}
                </div>
            </Card>

            <Card title="Vad räknas" lead="Köp av de här produkterna i Zettle syns på tavlan.">
                <ProductPicker
                    products={products}
                    error={productsError}
                    chosen={chosen}
                    onChange={(productUuids) => update({ productUuids })}
                />

                <Field label="En rad på topplistan per" group>
                    <div className="hub-choices">
                        <Choice
                            checked={board.groupBy === "variant"}
                            onClick={() => update({ groupBy: "variant" as GroupBy })}
                            title="Variant"
                            text="Varianterna av produkterna, t.ex. utskotten på alumniskatten"
                        />
                        <Choice
                            checked={board.groupBy === "product"}
                            onClick={() => update({ groupBy: "product" as GroupBy })}
                            title="Produkt"
                            text="Varje produkt för sig, t.ex. en produkt per drink"
                        />
                    </div>
                </Field>

                <PrefixField board={board} chosen={chosen} update={update} />
            </Card>

            <Card title="Visning">
                <Toggle
                    checked={board.logos}
                    onChange={(logos) => update({ logos })}
                    title="Utskottens loggor"
                    text="Raderna får D-seks utskottsloggor när namnen passar. Annars initialer, som för drinkar."
                />
                <Toggle
                    checked={board.showDonors}
                    onChange={(showDonors) => update({ showDonors })}
                    title="Givartavla"
                    text="Topplistan över dem som köpt mest. Namnet är kommentaren bartendern skriver på köpet; köp utan namn räknas ändå på topplistan."
                />
            </Card>

            <TextsCard board={board} update={update} />
        </>
    );
}

function Card({ title, lead, children }: { title: string; lead?: string; children: ReactNode }) {
    return (
        <section className="hub-card">
            <h3>{title}</h3>
            {lead && <p className="hub-lead">{lead}</p>}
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

function Choice({ checked, onClick, title, text }: { checked: boolean; onClick: () => void; title: string; text: string }) {
    return (
        <button type="button" role="radio" aria-checked={checked} className="hub-choice" onClick={onClick}>
            <b>{title}</b>
            <span>{text}</span>
        </button>
    );
}

function Toggle({ checked, onChange, title, text }: { checked: boolean; onChange: (v: boolean) => void; title: string; text: string }) {
    return (
        <label className="hub-toggle">
            <input type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} />
            <span className="hub-switch" aria-hidden />
            <span>
                <b>{title}</b>
                <span className="hub-hint">{text}</span>
            </span>
        </label>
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
                            <button type="button" className="quiet" title="Ta bort" onClick={() => remove(p.uuid)}>
                                ✕
                            </button>
                        </li>
                    ))}
                </ul>
            ) : (
                <p className="hub-hint">Inga produkter valda än. Sök nedan och lägg till.</p>
            )}

            <div className="hub-search">
                <input
                    type="search"
                    placeholder={products ? `Sök bland ${products.length} produkter, t.ex. "drink"` : "Hämtar produkter från Zettle…"}
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                />
                {matches.length > 1 && (
                    <button type="button" onClick={() => add(matches.map((p) => p.uuid))}>
                        Lägg till alla {matches.length}
                    </button>
                )}
            </div>

            {query && (
                <ul className="hub-results">
                    {matches.slice(0, MAX_RESULTS).map((p) => (
                        <li key={p.uuid}>
                            <button type="button" onClick={() => add([p.uuid])}>
                                <Thumb src={p.image} />
                                <span>
                                    {p.name}
                                    {p.variants.length > 0 && <small>{p.variants.join(", ")}</small>}
                                </span>
                                <b>+</b>
                            </button>
                        </li>
                    ))}
                    {matches.length === 0 && <li className="hub-hint">Inget matchar "{search.trim()}".</li>}
                    {matches.length > MAX_RESULTS && <li className="hub-hint">… och {matches.length - MAX_RESULTS} till. Skriv mer för att hitta rätt.</li>}
                </ul>
            )}
        </div>
    );
}

/** The product's picture from Zettle, or an empty square */
function Thumb({ src }: { src?: string }) {
    return src ? <img className="hub-thumb" src={src} alt="" loading="lazy" /> : <span className="hub-thumb" aria-hidden />;
}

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
    const raw = board.groupBy === "product" ? chosen.map((p) => p.name) : chosen.flatMap((p) => p.variants);
    const rows = rowNames(board, chosen);
    const suggestion = sharedPrefix(rows);

    return (
        <Field
            group
            label="Ta bort i början av namnen"
            hint='En per rad. "s0 - Drink -" gör "s0 - Drink - Mojito" till bara "Mojito".'
        >
            <textarea
                rows={2}
                placeholder="s0 - Drink -"
                value={board.stripPrefixes.join("\n")}
                onChange={(e) => update({ stripPrefixes: e.target.value.split("\n") })}
            />
            {suggestion && (
                <button
                    type="button"
                    className="hub-suggest"
                    onClick={() => update({ stripPrefixes: [...board.stripPrefixes.filter(Boolean), suggestion] })}
                >
                    Alla namn börjar med "{suggestion}". Ta bort det?
                </button>
            )}
            {raw.length > 0 && (
                <span className="hub-rows">
                    <span className="hub-hint">Raderna på tavlan:</span>
                    {rows.slice(0, 8).map((n, i) => (
                        <i key={i}>{n}</i>
                    ))}
                    {rows.length > 8 && <span className="hub-hint">+{rows.length - 8} till</span>}
                </span>
            )}
        </Field>
    );
}

/* ---------- texts ---------- */

type TextField = { key: keyof Texts; label: string; hint?: string; long?: boolean };

const TEXT_GROUPS: { title: string; donors?: boolean; fields: TextField[] }[] = [
    {
        title: "Överst",
        fields: [
            { key: "totalLabel", label: "Över summan" },
            { key: "countOne", label: "Antal köp, ett", hint: '"1 inbetalning"' },
            { key: "countMany", label: "Antal köp, flera", hint: '"12 inbetalningar"' },
        ],
    },
    {
        title: "Topplistan",
        fields: [
            { key: "groupHeading", label: "Rubrik" },
            { key: "groupEmpty", label: "Innan första köpet" },
        ],
    },
    {
        title: "Givartavlan",
        donors: true,
        fields: [
            { key: "donorHeading", label: "Rubrik" },
            { key: "donorEmpty", label: "Innan första köpet" },
            { key: "favourite", label: "Vad givaren köpt mest av", hint: "{mål} blir t.ex. utskottet." },
        ],
    },
    {
        title: "När någon köper",
        fields: [
            { key: "newItem", label: "Banderollen" },
            { key: "donation", label: "Raden om köpet", hint: "{belopp} blir summan och {mål} t.ex. utskottet." },
            { key: "tickerEmpty", label: "Senaste, innan första köpet" },
        ],
    },
    {
        title: "Längst ner",
        fields: [{ key: "steps", label: "Stegen", hint: "Ett steg per rad. **så här** blir fetstil.", long: true }],
    },
];

function TextsCard({ board, update }: { board: BoardConfig; update: (p: Partial<BoardConfig>) => void }) {
    const setText = (key: keyof Texts, value: string) => update({ texts: { ...board.texts, [key]: value } });
    return (
        <Card title="Texter" lead="Ändringarna syns direkt i förhandsvisningen.">
            <div className="hub-reset">
                <span className="hub-hint">Börja om från:</span>
                {PRESETS.map((p) => (
                    <button key={p.label} type="button" className="quiet" onClick={() => update({ texts: p.preset.texts })}>
                        {p.label}
                    </button>
                ))}
            </div>
            {TEXT_GROUPS.map((group) => (
                <fieldset key={group.title} className="hub-texts" disabled={group.donors && !board.showDonors}>
                    <legend>
                        {group.title}
                        {group.donors && !board.showDonors && <span className="hub-hint"> · givartavlan är avstängd</span>}
                    </legend>
                    {group.fields.map((f) => (
                        <Field key={f.key} label={f.label} hint={f.hint}>
                            {f.long ? (
                                <textarea rows={3} value={board.texts[f.key]} onChange={(e) => setText(f.key, e.target.value)} />
                            ) : (
                                <input value={board.texts[f.key]} onChange={(e) => setText(f.key, e.target.value)} />
                            )}
                        </Field>
                    ))}
                </fieldset>
            ))}
        </Card>
    );
}

/* ---------- the preview ---------- */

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
    if (data === "month") {
        const from = new Date(Date.now() - 30 * 86_400_000);
        params.set("from", from.toLocaleDateString("sv-SE"));
    }
    return `/preview${view ? `/${view}` : ""}?${params}`;
}

function PreviewPane({ draft, products }: { draft: Draft | null; products: HubProduct[] | null }) {
    const [view, setView] = useState("");
    const [data, setData] = useState<DataSource>("tonight");
    const [light, setLight] = useState("dark");
    const [screen, setScreen] = useState<readonly [number, number]>(SCREENS[0].value);
    const frame = useRef<HTMLIFrameElement>(null);
    const board = draft?.board ?? null;
    const simulation = useSimulation(data === "sim" ? board : null);

    // Sends the draft (and the simulated board) on every change, and again when the
    // preview (re)loads
    const latest = useRef({ board, simulated: simulation.data });
    latest.current = { board, simulated: simulation.data };
    const post = () => {
        const send = (message: PreviewMessage) => frame.current?.contentWindow?.postMessage(message, location.origin);
        if (latest.current.board) send({ type: "hub-preview", board: latest.current.board });
        if (latest.current.simulated) send({ type: "hub-preview-sim", data: latest.current.simulated });
    };
    useEffect(post, [board, simulation.data]);
    useEffect(() => {
        const onMessage = (e: MessageEvent) => {
            if (e.origin === location.origin && e.data?.type === "hub-preview-ready") post();
        };
        addEventListener("message", onMessage);
        return () => removeEventListener("message", onMessage);
    }, []);

    const url = previewUrl(view, data, light);
    const savedUrl = draft && !draft.isNew ? `/b/${draft.board.id}${view ? `/${view}` : ""}` : null;

    return (
        <section className="hub-preview">
            <div className="hub-preview-bar">
                <Segmented items={VIEWS} value={view} onChange={setView} />
                <Segmented items={DATA} value={data} onChange={setData} />
                <Segmented items={LIGHT} value={light} onChange={setLight} />
                <Segmented items={SCREENS} value={screen} onChange={setScreen} />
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
                                    Öppna sparade tavlan ↗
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
    const [data, setData] = useState<Leaderboard | null>(null);
    const [error, setError] = useState<string | null>(null);
    const rowsKey = board && JSON.stringify([board.id, board.productUuids, board.groupBy, board.stripPrefixes, board.logos]);
    const latest = useRef(board);
    latest.current = board;

    useEffect(() => setSales([]), [rowsKey]);
    useEffect(() => {
        if (!rowsKey) return setData(null);
        let cancelled = false;
        call<Leaderboard>("POST", "/api/hub/simulate", { board: latest.current, sales })
            .then((d) => !cancelled && (setData(d), setError(null)))
            .catch((e) => !cancelled && setError(e instanceof Error ? e.message : String(e)));
        return () => {
            cancelled = true;
        };
    }, [rowsKey, sales]);

    return {
        sales,
        data,
        error,
        add: (...more: SimulatedSale[]) => setSales((s) => [...s, ...more]),
        reset: () => setSales([]),
    };
}

function SimulationBar({ board, products, simulation }: { board: BoardConfig; products: HubProduct[] | null; simulation: Simulation }) {
    const chosen = board.productUuids.map((uuid) => products?.find((p) => p.uuid === uuid)).filter((p) => p !== undefined);
    const rows = [...new Set(rowNames(board, chosen))];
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
                placeholder={board.showDonors ? "Namn (valfritt)" : "Namn (syns inte, givartavlan är av)"}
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
