// Prints what a fork needs to know before merging upstream: what upstream changed and why,
// and which of those files the fork also changed, with the record that explains each.
// Usage, from the fork's root: node skills/merge-upstream/scripts/merge-context.ts [upstream-ref]
import { execFileSync } from "node:child_process";
import { asList, parseFrontmatter } from "../../../checks/src/frontmatter.ts";
import {
	covers,
	DEFAULT_UPSTREAM,
	loadRecords,
} from "../../../checks/src/rules/drift.ts";

const root = process.cwd();
const ref = process.argv[2] ?? DEFAULT_UPSTREAM;

function git(...args: string[]): string {
	try {
		return execFileSync("git", args, {
			cwd: root,
			encoding: "utf8",
			stdio: ["ignore", "pipe", "ignore"],
			maxBuffer: 64 * 1024 * 1024,
		});
	} catch {
		return "";
	}
}

/** Path to status (`A`, `M` or `D`) for a diff from the merge base. */
function changed(...to: string[]): Map<string, string> {
	const parts = git(
		"diff",
		"--name-status",
		"--no-renames",
		"-z",
		base,
		...to,
	).split("\0");
	const files = new Map<string, string>();
	for (let i = 0; i + 1 < parts.length; i += 2)
		files.set(parts[i + 1], parts[i][0]);
	return files;
}

const base = git("merge-base", "HEAD", ref).trim();
if (base === "") {
	console.error(
		`no shared history with ${ref}: add the app's repository as the upstream remote and run git fetch upstream`,
	);
	process.exit(1);
}
const head = git("rev-parse", ref).trim();
const commits = git("rev-list", "--count", `${base}..${ref}`).trim();
console.log(
	`upstream ${ref}: ${commits} commit(s) since the last merge (${base.slice(0, 12)}..${head.slice(0, 12)})`,
);
if (commits === "0") {
	console.log("nothing to merge");
	process.exit(0);
}

const theirs = changed(ref);
const ours = changed();
const { records, findings } = loadRecords(root);

console.log("\n## What upstream changed and why (its change files)\n");
const notes = [...theirs]
	.filter(
		([path, status]) => status === "A" && /^\.changes\/[^/]+\.md$/.test(path),
	)
	.map(([path]) => path)
	.sort();
if (notes.length === 0) console.log("none: read `git log` for the range above");
for (const path of notes) {
	const front = parseFrontmatter(git("show", `${ref}:${path}`));
	const impact = asList(front?.data["spec-impact"]).join(", ") || "?";
	const ids = asList(front?.data.requirements).join(", ");
	console.log(`- ${path}  [${impact}${ids ? `: ${ids}` : ""}]`);
	console.log(`  ${(front?.body ?? "").trim().replace(/\s+/g, " ")}`);
}

console.log("\n## Files both sides changed (where conflicts will be)\n");
const both = [...theirs.keys()].filter((path) => ours.has(path)).sort();
let unrecorded = 0;
if (both.length === 0) console.log("none: the merge should apply cleanly");
for (const path of both) {
	const covering = records.filter((record) =>
		record.files.some((entry) => covers(entry, path)),
	);
	const internal = path.split("/").includes("internal") ? "  (internal)" : "";
	console.log(
		`- ${path}  upstream ${theirs.get(path)}, fork ${ours.get(path)}${internal}`,
	);
	if (covering.length === 0 && ours.get(path) !== "A") {
		unrecorded++;
		console.log(
			"  NO RECORD: nothing says why the fork changed this. Ask a person before resolving.",
		);
	}
	for (const record of covering) {
		console.log(`  ${record.file}`);
		console.log(`    why: ${record.why}`);
		console.log(`    reapply: ${record.reapply}`);
	}
}

const untouched = records.filter(
	(record) =>
		!both.some((path) => record.files.some((entry) => covers(entry, path))),
);
console.log(
	`\n${untouched.length} customization record(s) cover files upstream did not touch.`,
);
for (const finding of findings)
	console.log(`malformed record ${finding.file}: ${finding.message}`);
if (unrecorded > 0 || findings.length > 0) process.exitCode = 1;
