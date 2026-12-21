import { useId, useLayoutEffect, useRef, useState } from "preact/hooks";

/** The path that joins the stops. It is drawn from where the stops really are, so it follows any text size and any extra stop. */
export function Trail({ last }: { last: boolean }) {
    const ref = useRef<SVGSVGElement>(null);
    const [d, setD] = useState("");
    useLayoutEffect(() => {
        const path = ref.current!.parentElement!;
        const draw = () => {
            const box = path.getBoundingClientRect();
            const stops = [...path.querySelectorAll(".stop-wrap > .stop > .node")].map((n) => {
                const r = n.getBoundingClientRect();
                return [r.left + r.width / 2 - box.left, r.top + r.height / 2 - box.top];
            }).sort((a, b) => b[1] - a[1]);
            const points = [[box.width / 2, box.height + 30], ...stops, ...(last ? [] : [[box.width / 2, -60]])];
            setD(points.map(([x, y], i) => {
                if (i === 0) return `M${x} ${y}`;
                const [px, py] = points[i - 1], mid = (py + y) / 2;
                return `C${px} ${mid} ${x} ${mid} ${x} ${y}`;
            }).join(""));
        };
        draw();
        const watch = new ResizeObserver(draw);
        watch.observe(path);
        for (const wrap of path.querySelectorAll(".stop-wrap")) watch.observe(wrap);
        return () => watch.disconnect();
    }, [last]);
    return <svg ref={ref} class="trail" aria-hidden="true"><path class="bank" d={d} /><path class="road" d={d} /><path class="dots" d={d} /></svg>;
}

/** Sky, mountains and rolling hills behind a world, in that world's colours. */
export function Land() {
    const id = useId();
    return (
        <div class="land" aria-hidden="true">
            <svg class="hills" width="100%" height="100%"><defs>
                <linearGradient id={`${id}-g`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" class="hill-top" /><stop offset="1" class="hill-end" /></linearGradient>
                <pattern id={`${id}-p`} width="560" height="420" y="150" patternUnits="userSpaceOnUse">
                    <path d="M0 60C90 0 180 20 280 50s190 30 280 10v180H0z" fill={`url(#${id}-g)`} /><path d="M0 250c120 40 200-40 300-30s180 60 260 30v170H0z" fill={`url(#${id}-g)`} />
                </pattern></defs><rect y="150" width="100%" height="100%" fill={`url(#${id}-p)`} /></svg>
            <svg class="peaks" viewBox="0 0 520 190" preserveAspectRatio="xMidYMax slice">
                <path class="peak" d="M0 190v-62l70-62 58 56 84-92 92 96 60-52 78 66 78-46v96z" /><path class="snow" d="m212 30 27 28-16-5-11 11-11-11-13 5zM70 66l18 17-11-2-8 7-9-8-8 3z" />
                <path class="cloud" d="M372 52a16 16 0 0 1 30-6 19 19 0 0 1 34 7 12 12 0 0 1 1 24h-66a13 13 0 0 1 1-25zM112 42a11 11 0 0 1 20-4 13 13 0 0 1 24 5 9 9 0 0 1 0 17h-44a9 9 0 0 1 0-18z" />
            </svg>
        </div>
    );
}
