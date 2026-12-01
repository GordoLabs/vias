// Prints the next free requirement ID for a module.
// Usage, from the repository root: node skills/write-spec/scripts/next-id.ts <module-dir> [count]
import { loadRepo } from "../../../checks/lib/load.ts";

// In an app's own repository the module is the repository: pass `.`.
const given = process.argv[2]?.replace(/\/+$/, "");
const dir = given === "." ? "" : given;
const count = Number(process.argv[3] ?? "1");
if (dir === undefined || !Number.isInteger(count) || count < 1) {
	console.error("usage: next-id.ts <module-dir> [count]");
	process.exit(2);
}

const repo = loadRepo(process.cwd());
const spec = repo.specs.find((s) => s.module.dir === dir);
if (!spec) {
	console.error(`${given} is not a module`);
	process.exit(1);
}
const prefix = spec.parsed?.prefix;
if (!prefix) {
	console.error(`${spec.file} is missing or has no prefix in its front matter`);
	process.exit(1);
}

// Retired IDs count as used: an ID is never reused.
const used = [
	...(spec.parsed?.requirements.map((r) => r.id) ?? []),
	...repo.retired,
];
let highest = 0;
for (const id of used) {
	const match = new RegExp(`^${prefix}-R(\\d+)$`).exec(id);
	if (match) highest = Math.max(highest, Number(match[1]));
}
for (let i = 1; i <= count; i++) {
	console.log(`${prefix}-R${String(highest + i).padStart(3, "0")}`);
}
