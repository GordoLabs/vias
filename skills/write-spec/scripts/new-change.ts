// Writes the change file for the current change.
// Usage, from the repository root:
//   node skills/write-spec/scripts/new-change.ts <slug> --impact <none|editorial|adds|updates|removes>[,...]
//     [--requirements ID,ID] [--ticket T] --description "One or two sentences."
import { existsSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const IMPACTS = ["none", "editorial", "adds", "updates", "removes"];

const args = process.argv.slice(2);
const slug = args[0];
const option = (name: string): string | undefined => {
	const at = args.indexOf(`--${name}`);
	return at === -1 ? undefined : args[at + 1];
};
const fail = (message: string): never => {
	console.error(message);
	process.exit(2);
};

if (!slug || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) {
	fail("first argument must be a slug such as add-late-fee");
}
const impacts = (option("impact") ?? "").split(",").filter(Boolean);
if (impacts.length === 0 || impacts.some((i) => !IMPACTS.includes(i))) {
	fail(`--impact must be one or more of: ${IMPACTS.join(", ")}`);
}
const standsAlone = impacts.includes("none") || impacts.includes("editorial");
if (standsAlone && impacts.length > 1) {
	fail("none and editorial stand alone");
}
const requirements = (option("requirements") ?? "").split(",").filter(Boolean);
if (!standsAlone && requirements.length === 0) {
	fail("--requirements must list the IDs added, edited or deleted");
}
const description = option("description")?.trim();
if (!description) fail("--description is required");
const ticket = option("ticket");

const dir = join(process.cwd(), ".changes");
mkdirSync(dir, { recursive: true });
let highest = 0;
for (const name of readdirSync(dir)) {
	const match = /^(\d+)-/.exec(name);
	if (match) highest = Math.max(highest, Number(match[1]));
}
const name = `${String(highest + 1).padStart(4, "0")}-${slug}.md`;
const path = join(dir, name);
if (existsSync(path)) fail(`${path} already exists`);

const lines = [
	"---",
	`spec-impact: ${impacts.length === 1 ? impacts[0] : `[${impacts.join(", ")}]`}`,
];
if (requirements.length > 0) {
	lines.push(`requirements: [${requirements.join(", ")}]`);
}
if (ticket) lines.push(`ticket: ${ticket}`);
lines.push("---", "", description as string, "");
writeFileSync(path, lines.join("\n"));
console.log(`.changes/${name}`);
