// Fails a public build that carries private study material: the word HOCK, card ids, or tracked card packs.
// Usage: node scripts/check-public.mjs <dir>
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const dir = process.argv[2];
if (!dir) {
    console.error("Usage: node scripts/check-public.mjs <dir>");
    process.exit(2);
}

const files = (d) => readdirSync(d).flatMap((name) => {
    const path = join(d, name);
    return statSync(path).isDirectory() ? files(path) : [path];
});

const problems = [];
for (const file of files(dir)) {
    const text = readFileSync(file, "latin1");
    const hock = /\bHOCK\b/i.exec(text);
    if (hock) problems.push(`${file}: contains "${hock[0]}"`);
    const id = /(["'`])u\d+[a-z]-\d+\1/.exec(text);
    if (id) problems.push(`${file}: contains a pack card id ${id[0]}`);
}
const tracked = execFileSync("git", ["ls-files", "packs/", "*.pack.json"], { encoding: "utf8" }).trim();
if (tracked !== "") problems.push(`the repository tracks card packs: ${tracked.split("\n").join(", ")}`);

if (problems.length > 0) {
    console.error("Public build carries private study material:");
    for (const p of problems) console.error(`- ${p}`);
    process.exit(1);
}
console.log("Public build is clean");
