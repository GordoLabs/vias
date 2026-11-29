// Creates the next decision record and adds it to the index.
// Usage, from the repository root: node skills/write-adr/scripts/new-adr.ts "<decision, as a short sentence>"
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const title = process.argv[2]?.trim();
if (!title) {
	console.error('usage: new-adr.ts "<decision, as a short sentence>"');
	process.exit(2);
}

const dir = join(process.cwd(), "docs", "adr");
let highest = 0;
for (const name of readdirSync(dir)) {
	const match = /^(\d{4})-/.exec(name);
	if (match) highest = Math.max(highest, Number(match[1]));
}
const number = String(highest + 1).padStart(4, "0");
const slug = title
	.toLowerCase()
	.replace(/[^a-z0-9]+/g, "-")
	.replace(/^-|-$/g, "")
	.split("-")
	.slice(0, 8)
	.join("-");
const file = `${number}-${slug}.md`;
const today = new Date().toISOString().slice(0, 10);

writeFileSync(
	join(dir, file),
	`# ADR-${number}: ${title}

**Status:** accepted (${today})

## Context

What forced the choice, and which default or design document it departs from.

## Decision

What we do.

## Alternatives

What else was considered, and why not.

## Consequences

What this makes easier, what it makes harder, and what would make us revisit it.
`,
);

const indexPath = join(dir, "README.md");
const index = readFileSync(indexPath, "utf8").replace(/\n*$/, "\n");
writeFileSync(indexPath, `${index}| [ADR-${number}](${file}) | ${title} |\n`);

console.log(`docs/adr/${file}`);
console.log(`ADR-${number}`);
