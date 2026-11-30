// Works out what the sync should do, from the catalog and what GitHub says now. Reads only; changes nothing.
import { parseFrontmatter } from "../../checks/src/frontmatter.ts";
import { type Entry, slug, upstreamStatus, versionOf } from "./entries.ts";
import {
	api,
	type Comparison,
	type ContentItem,
	type Gh,
	type PullRequest,
	type Release,
	type RepoInfo,
	raw,
} from "./github.ts";
import { type Submission, submission } from "./policy.ts";

export const RECORDS_DIR = ".customizations";

export type Action =
	/** Something wrong with an entry or a fork. `error` fails the run. */
	| {
			kind: "problem";
			level: "error" | "notice";
			entry: string;
			requirement: string;
			message: string;
	  }
	/** CATALOG-R010: move a `use` entry, and its package, to upstream's latest release. */
	| {
			kind: "bump";
			entry: string;
			file: string;
			from: string;
			to: string;
			package?: string;
			version?: string;
	  }
	/** CATALOG-R011: merge upstream's release into the fork. Needs an agent; not applied yet. */
	| { kind: "merge-upstream"; entry: string; fork: string; release: string }
	/** CATALOG-R012: prepare a candidate as its own upstream pull request. Needs an agent; not applied yet. */
	| {
			kind: "package";
			entry: string;
			fork: string;
			record: string;
			submission: Submission;
	  }
	/** CATALOG-R014: upstream released a submitted change, so its record can go. */
	| {
			kind: "retire";
			entry: string;
			fork: string;
			record: string;
			pr: string;
			release: string;
	  }
	/** CATALOG-R014: a `contribute` fork has no records left. Reported only: without the fork's drift check (R008), no records may mean unrecorded changes. */
	| { kind: "return-to-use"; entry: string; file: string; release: string };

/** Actions this code carries out itself; the rest need an agent and are only reported. */
export const APPLIED = new Set<Action["kind"]>(["bump"]);

const sameRepo = (a: string | undefined, b: string | undefined) =>
	a !== undefined && b !== undefined && a.toLowerCase() === b.toLowerCase();

const contains = (status: Comparison["status"] | undefined) =>
	status === "ahead" || status === "identical";

export function plan(entries: Entry[], run: Gh): Action[] {
	const actions: Action[] = [];
	for (const entry of entries) {
		if (entry.origin !== "open-source") continue;
		const problem = (
			requirement: string,
			message: string,
			level: "error" | "notice" = "error",
		) =>
			actions.push({
				kind: "problem",
				level,
				entry: entry.id,
				requirement,
				message,
			});

		const upstream = slug(entry.repository);
		if (!upstream) {
			problem(
				"CATALOG-R010",
				`${entry.repository} is not a GitHub repository, so the sync cannot follow its releases`,
				"notice",
			);
			continue;
		}
		const release = api<Release>(
			run,
			`repos/${upstream}/releases/latest`,
		)?.tag_name;
		if (!release) {
			problem(
				"CATALOG-R010",
				`${upstream} publishes no GitHub release, so there is nothing to move the pin to`,
				"notice",
			);
		}

		if (entry.relationship === "use") {
			if (release && release !== entry.pin) {
				const [manager, name] = entry.package.split(":");
				actions.push({
					kind: "bump",
					entry: entry.id,
					file: entry.file,
					from: entry.pin,
					to: release,
					...(manager === "npm" && name
						? { package: name, version: versionOf(release) }
						: {}),
				});
			}
			continue;
		}
		if (entry.relationship !== "contribute" && entry.relationship !== "fork")
			continue;

		// CATALOG-R007: the fork is public, a fork of upstream, under upstream's license, and holds the pin.
		const fork = slug(entry.fork);
		const info = fork ? api<RepoInfo>(run, `repos/${fork}`) : undefined;
		if (!fork || !info) {
			problem("CATALOG-R007", `fork ${entry.fork || "(none)"} cannot be read`);
			continue;
		}
		if (info.private || (info.visibility && info.visibility !== "public")) {
			problem("CATALOG-R007", `fork ${fork} is not public`);
		}
		if (!sameRepo(info.parent?.full_name, upstream)) {
			problem(
				"CATALOG-R007",
				`${fork} is not a GitHub fork of ${upstream} (its parent is ${info.parent?.full_name ?? "none"})`,
			);
		}
		const forkLicense = info.license?.spdx_id;
		if (
			forkLicense &&
			forkLicense !== "NOASSERTION" &&
			forkLicense !== entry.license
		) {
			problem(
				"CATALOG-R007",
				`fork ${fork} is licensed ${forkLicense}, but the entry says ${entry.license}`,
			);
		}
		if (!api(run, `repos/${fork}/commits/${encodeURIComponent(entry.pin)}`)) {
			problem("CATALOG-R007", `pin ${entry.pin} is not in fork ${fork}`);
		}

		// CATALOG-R011: the fork lacks upstream's latest release.
		const owner = fork.split("/")[0];
		if (release) {
			const status = api<Comparison>(
				run,
				`repos/${upstream}/compare/${encodeURIComponent(release)}...${owner}:${info.default_branch}`,
			)?.status;
			if (!contains(status)) {
				actions.push({
					kind: "merge-upstream",
					entry: entry.id,
					fork,
					release,
				});
			}
		}

		// CATALOG-R009, R012, R014: every record's upstream status, and what follows from it.
		const items =
			api<ContentItem[]>(run, `repos/${fork}/contents/${RECORDS_DIR}`) ?? [];
		const records = items.filter(
			(item) =>
				item.type === "file" &&
				item.name.endsWith(".md") &&
				item.name !== "README.md",
		);
		for (const record of records) {
			const front = parseFrontmatter(
				raw(run, `repos/${fork}/contents/${record.path}`) ?? "",
			);
			const status = front ? upstreamStatus(front.body) : undefined;
			if (!status) {
				problem(
					"CATALOG-R009",
					`${fork}: ${record.path} has no valid \`**Upstream:**\` line (candidate, submitted <url>, declined <url> or kept <reason>)`,
				);
				continue;
			}
			if (status.state === "candidate") {
				actions.push({
					kind: "package",
					entry: entry.id,
					fork,
					record: record.path,
					submission: submission(entry),
				});
			}
			if (status.state === "submitted" && release) {
				const match = /github\.com\/([^/]+\/[^/]+)\/pull\/(\d+)/.exec(
					status.url,
				);
				const pr = match
					? api<PullRequest>(run, `repos/${match[1]}/pulls/${match[2]}`)
					: undefined;
				if (pr?.merged_at && pr.merge_commit_sha) {
					const included = api<Comparison>(
						run,
						`repos/${upstream}/compare/${pr.merge_commit_sha}...${encodeURIComponent(release)}`,
					)?.status;
					if (contains(included)) {
						actions.push({
							kind: "retire",
							entry: entry.id,
							fork,
							record: record.path,
							pr: status.url,
							release,
						});
					}
				}
			}
		}
		if (
			entry.relationship === "contribute" &&
			records.length === 0 &&
			release
		) {
			actions.push({
				kind: "return-to-use",
				entry: entry.id,
				file: entry.file,
				release,
			});
		}
	}
	return actions;
}

export function describe(action: Action): string {
	switch (action.kind) {
		case "problem":
			return `${action.level}  ${action.entry}  ${action.requirement}  ${action.message}`;
		case "bump":
			return `bump  ${action.entry}  ${action.from} -> ${action.to}${action.package ? ` (npm ${action.package}@${action.version})` : ""}`;
		case "merge-upstream":
			return `merge-upstream  ${action.entry}  ${action.release} into ${action.fork} (needs an agent; not applied)`;
		case "package": {
			const who =
				action.submission.by === "sync"
					? "the sync submits"
					: `${action.submission.by === "person" ? "a person submits" : "not submitted"}: ${action.submission.reason}`;
			return `package  ${action.entry}  ${action.fork} ${action.record} (needs an agent; not applied; ${who})`;
		}
		case "retire":
			return `retire  ${action.entry}  ${action.fork} ${action.record}: ${action.pr} is in ${action.release} (applied by the fork's merge)`;
		case "return-to-use":
			return `return-to-use  ${action.entry}  no records left; pin ${action.release}`;
	}
}
