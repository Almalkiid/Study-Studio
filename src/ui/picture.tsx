import type { Picture as Pic } from "../core/picture";

/** Drawing units: the card is about 296 px wide on a 375 px phone, so 15-unit text shows at about 15 px. */
const W = 296;
const FONT = 15;
/** A safe guess at one character's width at 15 px, so a wrapped line never leaves its box */
const CHAR = 8.6;
const LINE = 18;
const PAD = 10;
const TWO = [{ x: 4, w: 130 }, { x: 162, w: 130 }];
const MID = { x: 83, w: 130 };
const WIDE = { x: 4, w: 292 };

interface Box { i: number; x: number; y: number; w: number; h: number; lines: string[]; result?: boolean }
type Cell = { i: number; x: number; w: number; result?: boolean };

/** Word wrap by an estimated width; a word too long for a line is broken. */
function wrap(text: string, width: number): string[] {
    const max = Math.max(4, Math.floor((width - 2 * PAD) / CHAR));
    const lines: string[] = [];
    let line = "";
    for (let word of text.trim().split(/\s+/)) {
        while (word.length > max) {
            if (line) { lines.push(line); line = ""; }
            lines.push(word.slice(0, max));
            word = word.slice(max);
        }
        if (!line) line = word;
        else if (line.length + 1 + word.length <= max) line += ` ${word}`;
        else { lines.push(line); line = word; }
    }
    if (line) lines.push(line);
    return lines;
}

/** Lays rows of boxes top to bottom; each row is as tall as its tallest box. Returns the boxes and the height used. */
function stack(labels: string[], rows: Cell[][], gaps: number[], top = 4, minH = 46): { boxes: Box[]; bottom: number } {
    const boxes: Box[] = [];
    let y = top;
    rows.forEach((row, r) => {
        const cells = row.map((c) => ({ ...c, lines: wrap(labels[c.i], c.w) }));
        const h = Math.max(minH, ...cells.map((c) => c.lines.length * LINE + 16));
        for (const c of cells) boxes.push({ i: c.i, x: c.x, y, w: c.w, h, lines: c.lines, result: c.result });
        y += h + (gaps[r] ?? 0);
    });
    return { boxes, bottom: y };
}

const centre = (b: Box) => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 });

/** An arrow from the edge of one box to the edge of another, along the line between their centres */
function Arrow({ from, to }: { from: Box | { x: number; y: number }; to: Box }) {
    const a = "w" in from ? centre(from) : from;
    const b = centre(to);
    const dx = b.x - a.x, dy = b.y - a.y;
    const leave = (box: Box) => Math.min((box.w / 2 + 3) / Math.abs(dx || 1e-9), (box.h / 2 + 3) / Math.abs(dy || 1e-9));
    const t0 = "w" in from ? leave(from) : 0;
    const t1 = 1 - leave(to);
    const s = { x: a.x + dx * t0, y: a.y + dy * t0 };
    const e = { x: a.x + dx * t1, y: a.y + dy * t1 };
    const len = Math.hypot(dx, dy) || 1;
    const u = { x: dx / len, y: dy / len };
    const head = [e, { x: e.x - 8 * u.x + 5 * u.y, y: e.y - 8 * u.y - 5 * u.x }, { x: e.x - 8 * u.x - 5 * u.y, y: e.y - 8 * u.y + 5 * u.x }];
    return (
        <g class="arrow">
            <line x1={s.x} y1={s.y} x2={e.x - 6 * u.x} y2={e.y - 6 * u.y} />
            <polygon points={head.map((p) => `${p.x},${p.y}`).join(" ")} />
        </g>
    );
}

const Mark = ({ x, y, text }: { x: number; y: number; text: string }) => <text class="mark" x={x} y={y} text-anchor="middle" dominant-baseline="central">{text}</text>;

/** Where each shape puts its boxes, and what joins them */
function layout(p: Pic): { boxes: Box[]; extra: (boxes: Box[]) => preact.JSX.Element[]; height: number; matrix?: { x: string[]; y: string[]; gridTop: number; gridH: number } } {
    const { labels } = p;
    const by = (boxes: Box[], i: number) => boxes.find((b) => b.i === i)!;
    const chain = (order: number[], loop: boolean) => (boxes: Box[]) =>
        order.slice(0, loop ? order.length : -1).map((i, k) => <Arrow key={`a${k}`} from={by(boxes, i)} to={by(boxes, order[(k + 1) % order.length])} />);
    switch (p.shape) {
        case "split": {
            const { boxes, bottom } = stack(labels, [[{ i: 0, ...TWO[0] }, { i: 1, ...TWO[1] }]], []);
            return { boxes, height: bottom + 4, extra: (b) => [<Mark key="vs" x={W / 2} y={centre(b[0]).y} text="vs" />] };
        }
        case "flow": {
            const { boxes, bottom } = stack(labels, labels.map((_, i) => [{ i, x: 34, w: 228 }]), labels.map(() => 24));
            return { boxes, height: bottom - 24 + 4, extra: chain(labels.map((_, i) => i), false) };
        }
        case "layers": {
            const order = labels.map((_, i) => labels.length - 1 - i);
            const { boxes, bottom } = stack(labels, order.map((i) => [{ i, ...WIDE }]), order.map(() => 6));
            return { boxes, height: bottom - 6 + 4, extra: () => [] };
        }
        case "timeline": {
            const { boxes, bottom } = stack(labels, [[{ i: 1, x: 73, w: 150 }], [{ i: 0, ...TWO[0] }, { i: 2, ...TWO[1] }]], [30]);
            return { boxes: boxes.map((b) => (b.i === 1 ? { ...b, result: true } : b)), height: bottom + 4,
                extra: (b) => [<Arrow key="l" from={by(b, 1)} to={by(b, 0)} />, <Arrow key="r" from={by(b, 1)} to={by(b, 2)} />] };
        }
        case "join": {
            const parts = labels.length - 1;
            const rows: Cell[][] = parts === 3
                ? [[{ i: 0, ...TWO[0] }, { i: 1, ...TWO[1] }], [{ i: 2, ...MID }]]
                : parts === 2 ? [[{ i: 0, ...TWO[0] }, { i: 1, ...TWO[1] }]]
                    : [[{ i: 0, ...TWO[0] }, { i: 1, ...TWO[1] }], [{ i: 2, ...TWO[0] }, { i: 3, ...TWO[1] }]];
            const all = stack(labels, [...rows, [{ i: parts, ...WIDE, result: true }]], [...rows.map((_, r) => (r < rows.length - 1 ? 22 : 34))]);
            return { boxes: all.boxes, height: all.bottom + 4, extra: (b) => {
                const marks = [<Mark key="p0" x={W / 2} y={centre(by(b, 0)).y} text="+" />];
                if (parts >= 3) marks.push(<Mark key="p1" x={W / 2} y={by(b, 0).y + by(b, 0).h + 11} text="+" />);
                if (parts === 4) marks.push(<Mark key="p2" x={W / 2} y={centre(by(b, 2)).y} text="+" />);
                const last = by(b, parts - 1);
                marks.push(<Arrow key="to" from={{ x: W / 2, y: last.y + last.h - 3 }} to={by(b, parts)} />);
                return marks;
            } };
        }
        case "cycle": {
            const n = labels.length;
            const rows: Cell[][] = n === 3 ? [[{ i: 0, ...MID }], [{ i: 2, ...TWO[0] }, { i: 1, ...TWO[1] }]]
                : n === 4 ? [[{ i: 0, ...TWO[0] }, { i: 1, ...TWO[1] }], [{ i: 3, ...TWO[0] }, { i: 2, ...TWO[1] }]]
                    : [[{ i: 0, ...MID }], [{ i: 4, ...TWO[0] }, { i: 1, ...TWO[1] }], [{ i: 3, ...TWO[0] }, { i: 2, ...TWO[1] }]];
            const { boxes, bottom } = stack(labels, rows, rows.map(() => 28));
            return { boxes, height: bottom - 28 + 4, extra: chain(labels.map((_, i) => i), true) };
        }
        case "matrix": {
            const cells: Cell[][] = [[{ i: 2, x: 36, w: 128 }, { i: 3, x: 168, w: 128 }], [{ i: 4, x: 36, w: 128 }, { i: 5, x: 168, w: 128 }]];
            let minH = 60;
            let grid = stack(labels, cells, [4], 4, minH);
            let yLines = wrap(labels[1], grid.bottom - 4);
            while (yLines.length > 2 && minH < 200) {
                minH += 8;
                grid = stack(labels, cells, [4], 4, minH);
                yLines = wrap(labels[1], grid.bottom - 4);
            }
            const xLines = wrap(labels[0], 260);
            return { boxes: grid.boxes, height: grid.bottom + 6 + xLines.length * LINE + 4, extra: () => [],
                matrix: { x: xLines, y: yLines, gridTop: 4, gridH: grid.bottom - 4 } };
        }
    }
}

/**
 * A card's diagram, drawn from its shape and words. A blank question shows one label as a dashed "?" box until it is
 * answered, then the right label in its place. Screen readers get the labels as a list.
 */
export function Picture({ picture, blank, reveal }: { picture: Pic; blank?: number; reveal?: boolean }) {
    const { boxes, extra, height, matrix } = layout(picture);
    return (
        <figure class="pic">
            <svg aria-hidden="true" viewBox={`0 0 ${W} ${height}`} font-size={FONT}>
                {extra(boxes)}
                {boxes.map((b) => {
                    const hidden = b.i === blank && !reveal;
                    const state = b.i !== blank ? "" : reveal ? " filled" : " blank";
                    const lines = hidden ? ["?"] : b.lines;
                    const first = b.y + b.h / 2 - ((lines.length - 1) * LINE) / 2;
                    return (
                        <g key={b.i} class={`box${b.result ? " result" : ""}${state}`} data-label={b.i}>
                            <rect x={b.x} y={b.y} width={b.w} height={b.h} rx="10" />
                            {lines.map((l, k) => (
                                <text key={k} x={b.x + b.w / 2} y={first + k * LINE} text-anchor="middle" dominant-baseline="central">{l}</text>
                            ))}
                        </g>
                    );
                })}
                {matrix && (
                    <g class="axis">
                        {matrix.x.map((l, k) => (
                            <text key={`x${k}`} x={36 + 130} y={matrix.gridTop + matrix.gridH + 6 + LINE / 2 + k * LINE} text-anchor="middle" dominant-baseline="central">{l}</text>
                        ))}
                        {matrix.y.map((l, k) => {
                            const x = 18 - ((matrix.y.length - 1) * 16) / 2 + k * 16;
                            const y = matrix.gridTop + matrix.gridH / 2;
                            return <text key={`y${k}`} x={x} y={y} transform={`rotate(-90 ${x} ${y})`} text-anchor="middle" dominant-baseline="central">{l}</text>;
                        })}
                    </g>
                )}
            </svg>
            <ul class="sr-only">
                {picture.labels.map((l, i) => <li key={i}>{i === blank && !reveal ? "blank" : l}</li>)}
            </ul>
        </figure>
    );
}
