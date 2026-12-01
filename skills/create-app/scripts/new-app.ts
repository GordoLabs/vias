// Scaffolds a new app's repository: the module files (SPEC.md, AGENTS.md, CLAUDE.md, personas/,
// contracts/, user-skills/, tests/golden/), the platform pin (platform.json, scripts/sync-platform.sh) and the
// links that make the check CLI and the skills run from the new repository's root.
// Usage, from a checkout of the platform or from any app's repository:
//   node skills/create-app/scripts/new-app.ts <directory> <PREFIX> "<purpose sentence>"
import { execFileSync } from "node:child_process";
import {
	chmodSync,
	existsSync,
	mkdirSync,
	readdirSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { basename, join, resolve } from "node:path";
import { loadRepo } from "../../../checks/src/load.ts";
import { PREFIX_PATTERN, prefixOf } from "../../../checks/src/spec.ts";

const [rawDir, prefix, rawPurpose] = process.argv.slice(2);
const usage = (message: string): never => {
	console.error(message);
	console.error('usage: new-app.ts <directory> <PREFIX> "<purpose sentence>"');
	process.exit(2);
};
const refuse = (message: string): never => {
	console.error(message);
	process.exit(1);
};

if (!rawDir) usage("a directory for the new repository is required");
const dir = resolve(rawDir);
const name = basename(dir);
if (!/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/.test(name)) {
	usage(
		"the directory name must be lower-case words joined by hyphens, such as shop-floor",
	);
}
if (!prefix || !PREFIX_PATTERN.test(prefix)) {
	usage("PREFIX must be an upper-case module prefix such as SHOP");
}
const purpose = (rawPurpose ?? "").replace(/\s+/g, " ").trim();
if (purpose === "") usage("a purpose sentence is required");
if (existsSync(dir) && readdirSync(dir).length > 0) {
	refuse(`${dir} already exists and is not empty`);
}

// The platform is the checkout this script runs from: the platform repository itself,
// or the pinned copy in an app's .platform/.
const platform = resolve(import.meta.dirname, "../../..");
if (dir === platform || dir.startsWith(`${platform}/`)) {
	refuse(
		"an app is its own repository: choose a directory outside the platform",
	);
}
const git = (...args: string[]): string | undefined => {
	try {
		return execFileSync("git", ["-C", platform, ...args], {
			encoding: "utf8",
			stdio: ["ignore", "pipe", "ignore"],
		}).trim();
	} catch {
		return undefined;
	}
};
const tag = git("describe", "--tags", "--abbrev=0");
if (!tag) refuse("the platform checkout has no release tag to pin");
const repository =
	git("remote", "get-url", "origin") ?? "git@github.com:GordoLabs/vias.git";

// A prefix is taken if a platform module's spec sets it or a retired ID used it.
// Other apps' prefixes are not visible from here: step 1 of the skill covers them.
const repo = loadRepo(platform);
const owner = repo.specs.find((spec) => spec.parsed?.prefix === prefix);
if (owner) refuse(`prefix ${prefix} is already used by ${owner.module.dir}`);
if ([...repo.retired].some((id) => prefixOf(id) === prefix)) {
	refuse(`prefix ${prefix} was used by IDs in spec/retired-ids.txt`);
}

const words = name.split("-").join(" ");
const title = `${words[0].toUpperCase()}${words.slice(1)}`;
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

**Purpose:** ${sentence} This repository is the app; the platform (Core, packs, the check CLI, the skills) is a separate repository pinned by tag.

**Status:** placeholder. Nothing is built yet.

## The platform

\`platform.json\` pins the platform repository at a release tag, and \`sh scripts/sync-platform.sh\` checks that tag out into \`.platform/\`, which is not committed. Three links point into it: \`checks/\` (the check CLI), \`skills/\` and \`.claude/skills\` (the skills). To take a platform update, change the tag, run the script, then the checks.

## Rules

- Requirements live in \`SPEC.md\`; every active one needs a passing test tagged \`[${prefix}-Rnnn]\`.
- Code nothing outside this app may rely on goes under an \`internal/\` directory.
- This app depends on the pinned platform and on nothing else. It meets other apps at a published contract, never at their code.
- Every change adds one file under \`.changes/\` declaring its spec impact.
- See \`.platform/AGENTS.md\` for the platform's rules and \`checks/AGENTS.md\` for the checks.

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
	"user-skills/.gitkeep": "",
	"tests/golden/.gitkeep": "",
	".changes/.gitkeep": "",
	"docs/adr/README.md": `# Decision records

One file per decision that belongs to this app, named \`NNNN-short-title.md\`. A requirement links to one with \`**Why:** ADR-NNNN\`. A decision that is reversed is replaced: the old record is deleted or rewritten in place, so every record here is in force. Platform decisions live in the platform repository's \`docs/adr/\` (read here from \`.platform/docs/adr/\`).

| ID  | Decision |
| --- | -------- |
`,
	"platform.json": `${JSON.stringify({ repository, tag }, null, "\t")}\n`,
	".gitignore":
		"node_modules/\n.reports/\ndist/\n.platform/\n.DS_Store\n.env\n.env.*\n",
	"scripts/sync-platform.sh": `#!/bin/sh
# Puts the platform (check CLI, skills, Core personas and decision records) in
# .platform/ at the tag pinned in platform.json. Run it after cloning and after
# changing the tag:
#
#   sh scripts/sync-platform.sh
#
# PLATFORM_REPOSITORY overrides the repository URL, for CI or an HTTPS clone.
set -eu
root=$(cd "$(dirname "$0")/.." && pwd)
field() { sed -n "s/.*\\"$1\\": *\\"\\([^\\"]*\\)\\".*/\\1/p" "$root/platform.json"; }
repository="\${PLATFORM_REPOSITORY:-$(field repository)}"
tag=$(field tag)
target="$root/.platform"

if [ ! -d "$target/.git" ]; then
	rm -rf "$target"
	git init --quiet "$target"
	git -C "$target" remote add origin "$repository"
fi
git -C "$target" fetch --quiet --depth 1 origin "refs/tags/$tag:refs/tags/$tag"
git -C "$target" -c advice.detachedHead=false checkout --quiet --force "$tag"
echo "platform $tag in .platform/"
`,
};
const links: Record<string, string> = {
	checks: ".platform/checks",
	skills: ".platform/skills",
	".claude/skills": "../.platform/skills",
};

for (const [path, content] of Object.entries(files)) {
	const target = join(dir, path);
	mkdirSync(join(target, ".."), { recursive: true });
	writeFileSync(target, content);
	console.log(`${name}/${path}`);
}
chmodSync(join(dir, "scripts/sync-platform.sh"), 0o755);
for (const [path, to] of Object.entries(links)) {
	mkdirSync(join(dir, path, ".."), { recursive: true });
	symlinkSync(to, join(dir, path));
	console.log(`${name}/${path} -> ${to}`);
}
console.log(`platform pinned at ${tag}`);
