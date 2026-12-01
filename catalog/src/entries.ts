// Reads catalog entries for the sync. The check CLI validates them (rules E1 to E5); this only loads them.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
	asList,
	asString,
	parseFrontmatter,
} from "../../checks/src/frontmatter.ts";

export const ENTRIES_DIR = "catalog/entries";

export interface Entry {
	/** Repo-relative path of the entry file. */
	file: string;
	id: string;
	kind: string;
	origin: string;
	repository: string;
	pin: string;
	license: string;
	access: string;
	relationship: string;
	fork: string;
	/** Where the stack consumes it from a package manager, such as `npm:better-auth`. */
	package: string;
	contributing: string;
	agreement: string;
	claSigned: string;
	botSignOff: string;
	automated: string;
	why: string[];
}

export function parseEntry(file: string, text: string): Entry | undefined {
	const parsed = parseFrontmatter(text);
	if (!parsed) return undefined;
	const field = (key: string) => asString(parsed.data[key]);
	return {
		file,
		id: field("id"),
		kind: field("kind"),
		origin: field("origin"),
		repository: field("repository"),
		pin: field("pin"),
		license: field("license"),
		access: field("access"),
		relationship: field("relationship"),
		fork: field("fork"),
		package: field("package"),
		contributing: field("contributing"),
		agreement: field("agreement"),
		claSigned: field("cla-signed"),
		botSignOff: field("bot-sign-off"),
		automated: field("automated"),
		why: asList(parsed.data.why).filter((link) => link !== ""),
	};
}

export function loadEntries(root: string): Entry[] {
	let names: string[];
	try {
		names = readdirSync(join(root, ENTRIES_DIR)).sort();
	} catch {
		return [];
	}
	const entries: Entry[] = [];
	for (const name of names) {
		if (!name.endsWith(".md")) continue;
		const file = `${ENTRIES_DIR}/${name}`;
		const entry = parseEntry(file, readFileSync(join(root, file), "utf8"));
		if (entry) entries.push(entry);
	}
	return entries;
}

/** `owner/name` from a GitHub URL, or undefined for anything else. */
export function slug(url: string): string | undefined {
	const match = /github\.com[/:]([^/\s]+)\/([^/\s]+?)(?:\.git)?\/?$/.exec(url);
	return match ? `${match[1]}/${match[2]}` : undefined;
}

/** The version number in a release tag: `v1.7.29` and `better-auth@1.7.29` both give `1.7.29`. */
export function versionOf(tag: string): string | undefined {
	return /(\d+(?:[._]\d+)+[\w.+-]*)$/.exec(tag)?.[1];
}

/** A customization record's upstream status, from its `**Upstream:**` line (CATALOG-R009). */
export type UpstreamStatus =
	| { state: "candidate" }
	| { state: "submitted"; url: string }
	| { state: "declined"; url: string }
	| { state: "kept"; reason: string };

export function upstreamStatus(body: string): UpstreamStatus | undefined {
	const line = /^\*\*Upstream:\*\*[ \t]*(\S.*)$/m.exec(body)?.[1]?.trim();
	if (!line) return undefined;
	const [state, ...rest] = line.split(/\s+/);
	const detail = rest.join(" ");
	if (state === "candidate" && detail === "") return { state };
	if (
		(state === "submitted" || state === "declined") &&
		/^https?:\/\//.test(detail)
	)
		return { state, url: detail };
	if (state === "kept" && detail !== "") return { state, reason: detail };
	return undefined;
}
