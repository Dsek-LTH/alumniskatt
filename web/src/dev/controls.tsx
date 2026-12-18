// Pieces shared by the dev panel (/dev) and the hub (/hub): option buttons and a
// preview of the board at a real screen size.

import { useLayoutEffect, useRef, useState, type ReactNode, type Ref } from "react";

export const SCREENS = [
    { value: [1920, 1080], label: "TV" },
    { value: [1080, 1920], label: "Stående" },
    { value: [1440, 900], label: "Laptop" },
    { value: [390, 844], label: "Mobil" },
] as const;

export function Group({ title, children }: { title: string; children: ReactNode }) {
    return (
        <section>
            <h2>{title}</h2>
            {children}
        </section>
    );
}

export function Segmented<T>({
    items,
    value,
    onChange,
}: {
    items: readonly { value: T; label: string }[];
    value: T;
    onChange: (value: T) => void;
}) {
    return (
        <div className="segmented">
            {items.map((item) => (
                <button
                    key={item.label}
                    aria-pressed={item.value === value}
                    onClick={() => onChange(item.value)}
                >
                    {item.label}
                </button>
            ))}
        </div>
    );
}

/**
 * Renders the page at the real screen size and scales it down to fit. `bar` replaces
 * the size and "open" line above it; `frameRef` reaches the iframe, e.g. to post to it.
 */
export function Preview({
    url,
    size,
    bar,
    frameRef,
}: {
    url: string;
    size: readonly [number, number];
    bar?: ReactNode;
    frameRef?: Ref<HTMLIFrameElement>;
}) {
    const stage = useRef<HTMLDivElement>(null);
    const [scale, setScale] = useState(1);
    const [w, h] = size;

    useLayoutEffect(() => {
        const el = stage.current;
        if (!el) return;
        const update = () => {
            const rect = el.getBoundingClientRect();
            setScale(Math.min(rect.width / w, rect.height / h, 1));
        };
        update();
        const observer = new ResizeObserver(update);
        observer.observe(el);
        return () => observer.disconnect();
    }, [w, h]);

    return (
        <main>
            {bar ?? (
                <div className="preview-bar">
                    <span>
                        {w} × {h} · {Math.round(scale * 100)} %
                    </span>
                    <a href={url} target="_blank">
                        Öppna i ny flik ↗
                    </a>
                </div>
            )}
            <div className="stage" ref={stage}>
                <iframe
                    ref={frameRef}
                    className="screen"
                    title="Förhandsvisning"
                    src={url}
                    style={{ width: w, height: h, transform: `translate(-50%, -50%) scale(${scale})` }}
                />
            </div>
        </main>
    );
}
