// Writes a customization record: which upstream files a fork changed, why, and how to redo it.
// Usage, from the fork's root:
//   node skills/record-customization/scripts/new-customization.ts <slug> --files <a,b> --why "<reason>" --reapply "<what must survive a merge>" [--requirements <ID,ID>]
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { RECORDS_DIR } from "../../../checks/src/rules/drift.ts";

const [slug, ...rest] = process.argv.slice(2);
const options: Record<string, string> = {};
for (let i = 0; i + 1 < rest.length; i += 2) options[rest[i]] = rest[i + 1];

const list = (value: string | undefined) =>
	(value ?? "")
		.split(",")
		.map((item) => item.trim())
		.filter((item) => item !== "");
const files = list(options["--files"]);
const requirements = list(options["--requirements"]);
const why = (options["--why"] ?? "").trim();
const reapply = (options["--reapply"] ?? "").trim();

if (!slug || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) {
	console.error("first argument must be a slug such as hourly-rate-column");
	process.exit(2);
}
if (files.length === 0 || why === "" || reapply === "") {
	console.error("--files, --why and --reapply are all required");
	process.exit(2);
}
const wild = files.filter((file) => /[*?]/.test(file));
if (wild.length > 0) {
	console.error(
		`no wildcards: list each file, or a directory ending in / (${wild.join(", ")})`,
	);
	process.exit(2);
}

const dir = join(process.cwd(), RECORDS_DIR);
mkdirSync(dir, { recursive: true });
const path = join(dir, `${slug}.md`);
if (existsSync(path)) {
	console.error(
		`${RECORDS_DIR}/${slug}.md exists: add the files to it instead`,
	);
	process.exit(1);
}
const front = [`files: [${files.join(", ")}]`];
if (requirements.length > 0)
	front.push(`requirements: [${requirements.join(", ")}]`);
writeFileSync(
	path,
	`---\n${front.join("\n")}\n---\n\n**Why:** ${why}\n**Reapply:** ${reapply}\n`,
);
console.log(`${RECORDS_DIR}/${slug}.md`);
