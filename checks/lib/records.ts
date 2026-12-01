// Customization records, for the skill scripts. `vias check drift` reads them
// the same way (checks/src/rules/drift.rs).
import { posix } from "node:path";
import { asList, parseFrontmatter } from "./frontmatter.ts";
import { type Finding, list, read } from "./repo.ts";

/** A repository is a fork of an app when it has this directory. */
export const RECORDS_DIR = ".customizations";
export const DEFAULT_UPSTREAM = "upstream/main";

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
