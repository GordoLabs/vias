// Scaffolds a new tenant module: SPEC.md, AGENTS.md, CLAUDE.md, personas/, contracts/, tests/golden/.
// Usage, from the repository root:
//   node skills/create-tenant/scripts/new-tenant.ts <name> <PREFIX> "<purpose sentence>"
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { loadRepo } from "../../../checks/src/load.ts";
import { isDir } from "../../../checks/src/repo.ts";
import { PREFIX_PATTERN, prefixOf } from "../../../checks/src/spec.ts";

const [name, prefix, rawPurpose] = process.argv.slice(2);
const usage = (message: string): never => {
	console.error(message);
	console.error('usage: new-tenant.ts <name> <PREFIX> "<purpose sentence>"');
	process.exit(2);
};
const refuse = (message: string): never => {
	console.error(message);
	process.exit(1);
};

if (!name || !/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/.test(name)) {
	usage("name must be lower-case words joined by hyphens, such as acme-wood");
}
if (!prefix || !PREFIX_PATTERN.test(prefix)) {
	usage("PREFIX must be an upper-case module prefix such as ACME");
}
const purpose = (rawPurpose ?? "").replace(/\s+/g, " ").trim();
if (purpose === "") usage("a purpose sentence is required");

const root = process.cwd();
if (!isDir(join(root, "tenants")) || !isDir(join(root, "checks"))) {
	usage("run this from the repository root");
}
const dir = `tenants/${name}`;
if (existsSync(join(root, dir))) refuse(`${dir} already exists`);

// A prefix is taken if any module's spec sets it or any retired ID used it.
const repo = loadRepo(root);
const owner = repo.specs.find((spec) => spec.parsed?.prefix === prefix);
if (owner) refuse(`prefix ${prefix} is already used by ${owner.module.dir}`);
if ([...repo.retired].some((id) => prefixOf(id) === prefix)) {
	refuse(`prefix ${prefix} was used by IDs in spec/retired-ids.txt`);
}

const words = name.split("-").join(" ");
const title = `${words[0].toUpperCase()}${words.slice(1)} tenant`;
const sentence = /[.!?]$/.test(purpose) ? purpose : `${purpose}.`;

const files: Record<string, string> = {
	"SPEC.md": `---
module: ${name}
prefix: ${prefix}
---

# ${title} spec

No requirements yet. Add each one as \`### ${prefix}-R001: <title>\` under a \`##\` section, in the format described in \`checks/AGENTS.md\`.
`,
	"AGENTS.md": `# ${title}

**Purpose:** ${sentence}

**Status:** placeholder. Nothing is built yet.

## Rules

- Requirements live in \`SPEC.md\`; every active one needs a passing test tagged \`[${prefix}-Rnnn]\`.
- Code other modules must not import goes under an \`internal/\` directory.
- See the root \`AGENTS.md\` for the tier rules and the checks.

## Extension points

None yet.

## Do not touch

Nothing yet.

## Stand-ins

None yet.

## Decisions

None yet.
`,
	"CLAUDE.md": "@AGENTS.md\n",
	"personas/.gitkeep": "",
	"contracts/.gitkeep": "",
	"tests/golden/.gitkeep": "",
};

for (const [path, content] of Object.entries(files)) {
	const target = join(root, dir, path);
	mkdirSync(join(target, ".."), { recursive: true });
	writeFileSync(target, content);
	console.log(`${dir}/${path}`);
}
