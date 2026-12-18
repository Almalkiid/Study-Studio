/** Four short waits and one adjustable wait, in whole minutes. */
export const waits = [4, 5, 6, 7] as const;
export function waitTimes(last: number) {
    if (!Number.isInteger(last) || last < 8 || last > 28) throw new RangeError("Choose 8 to 28 minutes");
    const values = [...waits, last];
    const sum = values.reduce((a, b) => a + b, 0);
    return { values, sum, mean: sum / values.length, median: values[2] };
}

/** One horizontal axis. Positive force points right. SI units throughout. */
export function cart(netForce: number, mass: number) {
    if (!Number.isInteger(netForce) || Math.abs(netForce) > 12) throw new RangeError("Choose −12 to 12 N");
    if (!Number.isInteger(mass) || mass < 1 || mass > 6) throw new RangeError("Choose 1 to 6 kg");
    return {
        acceleration: netForce / mass,
        direction: netForce < 0 ? "left" : netForce > 0 ? "right" : "none",
    };
}
