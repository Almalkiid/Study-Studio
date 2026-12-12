/** A diagram the app draws for an explanation card. The pack gives only the shape and its words, never any markup. */
export type Shape = "split" | "flow" | "cycle" | "timeline" | "join" | "layers" | "matrix";

export interface Picture {
    shape: Shape;
    /**
     * In the shape's order. split: left, right. flow and cycle: in order. timeline: before, the point, after.
     * join: the parts, then the result. layers: bottom first. matrix: x-axis, y-axis, then the cells top-left,
     * top-right, bottom-left, bottom-right.
     */
    labels: string[];
    /** 2 to 4 believable wrong labels for the blank question. Never drawn. */
    decoys?: string[];
}

export const SHAPES: Record<Shape, { min: number; max: number }> = {
    split: { min: 2, max: 2 },
    flow: { min: 2, max: 5 },
    cycle: { min: 3, max: 5 },
    timeline: { min: 3, max: 3 },
    join: { min: 3, max: 5 },
    layers: { min: 2, max: 4 },
    matrix: { min: 6, max: 6 },
};

export const LABEL_MAX = 28;

const words = (x: unknown): x is string[] => Array.isArray(x) && x.every((l) => typeof l === "string" && l.trim() !== "");

/** Everything wrong with a card's picture, one line each. Empty when it is fine. */
export function checkPicture(id: string, value: unknown): string[] {
    const p = value as Partial<Picture> | null;
    const shape = typeof p === "object" && p !== null ? p.shape : undefined;
    if (shape !== undefined && !Object.hasOwn(SHAPES, shape as string)) {
        return [`${id}: picture shape "${String(shape)}" is not one of ${Object.keys(SHAPES).join(", ")}`];
    }
    if (shape === undefined || !words(p!.labels)) return [`${id}: picture labels must be words`];
    const { min, max } = SHAPES[shape];
    const labels = p!.labels;
    if (labels.length < min || labels.length > max) {
        return [`${id}: a ${shape} picture needs ${min === max ? min : `${min} to ${max}`} labels`];
    }
    const problems: string[] = [];
    if (labels.some((l) => l.length > LABEL_MAX)) problems.push(`${id}: picture label is over ${LABEL_MAX} characters`);
    if (shape === "matrix" && !labels.slice(0, 2).every((l) => l.includes("→"))) {
        problems.push(`${id}: a matrix axis label must show its direction with →`);
    }
    const decoys = p!.decoys;
    if (decoys !== undefined && !(words(decoys) && decoys.length >= 2 && decoys.length <= 4
        && decoys.every((d) => d.length <= LABEL_MAX && !labels.includes(d)))) {
        problems.push(`${id}: picture decoys must be 2 to 4 new labels of up to ${LABEL_MAX} characters`);
    }
    return problems;
}

/** The labels a blank question may hide: all of them, except a matrix's two axes. */
export const blankable = (p: Picture): number[] => p.labels.map((_, i) => i).filter((i) => p.shape !== "matrix" || i >= 2);
