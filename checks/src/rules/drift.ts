import { join, posix } from "node:path";
import { asList, parseFrontmatter } from "../frontmatter.ts";
import type { Repo } from "../load.ts";
import { type Finding, isDir, list, read } from "../repo.ts";
import { changedFiles, git } from "./changes.ts";

/** A repository is a fork of an app when it has this directory. */
export const RECORDS_DIR = ".customizations";
export const DEFAULT_UPSTREAM = "upstream/main";

/** Regenerated, never merged by hand, so a difference from upstream needs no record. */
const LOCKFILES = new Set([
	"pnpm-lock.yaml",
	"package-lock.json",
	"yarn.lock",
	"uv.lock",
	"poetry.lock",
	"go.sum",
	"gradle.lockfile",
]);

export interface DriftResult {
	findings: Finding[];
	/** Set when the rules could not run, with the reason. */
	skipped?: string;
}

/** One file under `.customizations/`: why the fork edited upstream's files and how to redo the edit. */
export interface CustomizationRecord {
	file: string;
	/** Repo-relative paths; one ending in `/` covers everything under it. */
	files: string[];
	requirements: string[];
	why: string;
	reapply: string;
}

export function covers(entry: string, path: string): boolean {
	return entry === path || (entry.endsWith("/") && path.startsWith(entry));
}

function field(body: string, name: string): string {
	return (
		new RegExp(`^\\*\\*${name}:\\*\\*[ \\t]*(\\S.*)$`, "m").exec(body)?.[1] ??
		""
	).trim();
}

/** Reads every record, reporting the malformed ones under rule D3. */
export function loadRecords(root: string): {
	records: CustomizationRecord[];
	findings: Finding[];
} {
	const records: CustomizationRecord[] = [];
	const findings: Finding[] = [];
	for (const name of list(root, RECORDS_DIR)) {
		if (!name.endsWith(".md") || name === "README.md") continue;
		const file = `${RECORDS_DIR}/${name}`;
		const d3 = (message: string) =>
			findings.push({ rule: "D3", level: "error", message, file });
		const front = parseFrontmatter(read(root, file) ?? "");
		if (!front) {
			d3("customization record must start with front matter that sets `files`");
			continue;
		}
		const record: CustomizationRecord = {
			file,
			files: asList(front.data.files).map((path) => posix.normalize(path)),
			requirements: asList(front.data.requirements),
			why: field(front.body, "Why"),
			reapply: field(front.body, "Reapply"),
		};
		if (record.files.length === 0) d3("missing `files`");
		if (record.why === "") d3("missing a `**Why:**` line");
		if (record.reapply === "") d3("missing a `**Reapply:**` line");
		records.push(record);
	}
	return { records, findings };
}

/**
 * The fork rules. D1: every upstream file the fork changed or deleted is
 * listed in a record. D2: an edit to upstream's `internal/` code is called
 * out. D3: records are well formed and list only files that still differ.
 */
export function checkDrift(repo: Repo, upstream?: string): DriftResult {
	const root = repo.root;
	if (upstream === undefined && !isDir(join(root, RECORDS_DIR))) {
		return { findings: [] };
	}
	const ref = upstream ?? DEFAULT_UPSTREAM;
	if (!git(root, ["rev-parse", "--verify", "--quiet", `${ref}^{commit}`])) {
		return {
			findings: [],
			skipped: `no upstream ref \`${ref}\`: add the app's repository as the \`upstream\` remote and fetch it, or pass --upstream <ref>`,
		};
	}
	const base = git(root, ["merge-base", "HEAD", ref])?.trim();
	if (!base) {
		return {
			findings: [],
			skipped: `this branch shares no history with \`${ref}\``,
		};
	}

	const { records, findings } = loadRecords(root);
	const edited = [...changedFiles(root, base)]
		.filter(
			([path, status]) =>
				status !== "A" &&
				!path.startsWith(`${RECORDS_DIR}/`) &&
				!LOCKFILES.has(posix.basename(path)),
		)
		.map(([path]) => path)
		.sort();

	for (const path of edited) {
		const recorded = records.some((record) =>
			record.files.some((entry) => covers(entry, path)),
		);
		if (!recorded) {
			findings.push({
				rule: "D1",
				level: "error",
				message: `this upstream file differs from ${ref} and no record in ${RECORDS_DIR}/ lists it; a later merge will not know why or how to keep the change`,
				file: path,
			});
		}
		if (path.split("/").includes("internal")) {
			findings.push({
				rule: "D2",
				level: "warning",
				message:
					"this edits the app's internal code, which upstream may change at any time; expect conflicts, and ask upstream for an extension point",
				file: path,
			});
		}
	}
	for (const record of records) {
		for (const entry of record.files) {
			if (!edited.some((path) => covers(entry, path))) {
				findings.push({
					rule: "D3",
					level: "error",
					message: `lists \`${entry}\`, which no longer differs from ${ref}; remove the entry, or the record if nothing is left`,
					file: record.file,
				});
			}
		}
	}
	return { findings };
}
