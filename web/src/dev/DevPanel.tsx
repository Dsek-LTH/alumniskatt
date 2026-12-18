// Control panel for the demo server (`bun run demo`): add donations, load scenarios
// and preview the leaderboard at different screen sizes.

import { useEffect, useState } from "react";
import { Logo } from "../components/ui.tsx";
import { Group, Preview, Segmented, SCREENS } from "./controls.tsx";
import "./dev.css";

type Options = { committees: { name: string; logo: string }[]; names: string[] };

const VIEWS = [
    { value: "", label: "Båda" },
    { value: "committees", label: "Utskott" },
    { value: "donors", label: "Givare" },
];

const AMOUNTS = [
    { value: 15, label: "15 kr" },
    { value: 30, label: "30 kr" },
    { value: 45, label: "45 kr" },
    { value: 100, label: "100 kr" },
];

const SCENARIOS = [
    { value: "empty", label: "Tom" },
    { value: "early", label: "Tidig kväll" },
    { value: "full", label: "Full kväll" },
];

async function post(path: string, body: object) {
    const res = await fetch(path, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
    });
    if (!res.ok) throw new Error(`${res.status}`);
}

export default function DevPanel() {
    const [options, setOptions] = useState<Options>({ committees: [], names: [] });
    const [view, setView] = useState("");
    const [screen, setScreen] = useState<readonly [number, number]>(SCREENS[0].value);
    const [amount, setAmount] = useState(15);
    const [name, setName] = useState("Kalle Anka");
    const [auto, setAuto] = useState(false);
    const [log, setLog] = useState<{ id: number; text: string }[]>([]);
    // Bumped to reload the preview, e.g. after loading a scenario
    const [previewKey, setPreviewKey] = useState(0);

    useEffect(() => {
        fetch("/dev/api/options")
            .then((res) => res.json())
            .then(setOptions)
            .catch(() => addLog("Kunde inte nå demoservern. Kör `bun run demo`."));
    }, []);

    function addLog(text: string) {
        const time = new Date().toLocaleTimeString("sv-SE");
        setLog((entries) => [{ id: (entries[0]?.id ?? 0) + 1, text: `${time} · ${text}` }, ...entries].slice(0, 12));
    }

    /** Posts to the demo server and logs `text` on success, or the error */
    async function send(path: string, body: object, text: string) {
        try {
            await post(path, body);
            addLog(text);
            return true;
        } catch (e) {
            addLog(`Fel: ${e}`);
            return false;
        }
    }

    const donate = (committee: string) =>
        send("/dev/api/donate", { committee, name, amount }, `${name.trim() || "Anonym"} → ${committee}, ${amount} kr`);

    const randomDonation = () => send("/dev/api/donate", {}, "Slumpad inbetalning");

    async function loadScenario(scenario: { value: string; label: string }) {
        // Reload so the board starts fresh instead of animating every row at once
        if (await send("/dev/api/scenario", { scenario: scenario.value }, `Scenario: ${scenario.label}`)) {
            setPreviewKey((k) => k + 1);
        }
    }

    // randomDonation only uses state setters, so the first one stays valid
    useEffect(() => {
        if (!auto) return;
        const timer = setInterval(randomDonation, 2500);
        return () => clearInterval(timer);
    }, [auto]);

    const pickName = () => setName(options.names[Math.floor(Math.random() * options.names.length)] ?? "");

    const previewUrl = `/${view}?refresh=1`;

    return (
        <div className="dev-panel">
            <aside>
                <h1>
                    Alumniskatt <span>dev</span>
                </h1>

                <Group title="Vy">
                    <Segmented items={VIEWS} value={view} onChange={setView} />
                </Group>

                <Group title="Skärm">
                    <Segmented items={SCREENS} value={screen} onChange={setScreen} />
                </Group>

                <Group title="Givare">
                    <div className="donor-input">
                        <input
                            list="dev-names"
                            placeholder="Namn (tomt = anonym)"
                            value={name}
                            onChange={(e) => setName(e.target.value)}
                        />
                        <button title="Slumpa namn" onClick={pickName}>
                            🎲
                        </button>
                    </div>
                    <datalist id="dev-names">
                        {options.names.map((n) => (
                            <option key={n} value={n} />
                        ))}
                    </datalist>
                </Group>

                <Group title="Belopp">
                    <Segmented items={AMOUNTS} value={amount} onChange={setAmount} />
                </Group>

                <Group title="Betala till utskott">
                    <div className="committee-buttons">
                        {options.committees.map((c) => (
                            <button key={c.name} title={c.name} onClick={() => donate(c.name)}>
                                <Logo src={c.logo} className="" />
                                <span>{c.name}</span>
                            </button>
                        ))}
                    </div>
                    <p className="hint">Klicka på ett utskott för att lägga till en inbetalning.</p>
                </Group>

                <Group title="Händelser">
                    <div className="actions">
                        <button className="primary" onClick={randomDonation}>
                            Slumpa inbetalning
                        </button>
                        <button className={auto ? "on" : ""} onClick={() => setAuto((a) => !a)}>
                            Auto: {auto ? "på" : "av"}
                        </button>
                    </div>
                </Group>

                <Group title="Scenario">
                    <div className="actions">
                        {SCENARIOS.map((s) => (
                            <button key={s.value} onClick={() => loadScenario(s)}>
                                {s.label}
                            </button>
                        ))}
                    </div>
                </Group>

                <Group title="Logg">
                    <ol className="log">
                        {log.map((entry) => (
                            <li key={entry.id}>{entry.text}</li>
                        ))}
                    </ol>
                </Group>
            </aside>

            <Preview key={previewKey} url={previewUrl} size={screen} />
        </div>
    );
}
