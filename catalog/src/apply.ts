// Carries out the actions the sync can do without an agent, each as a pull request against this repository.
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Action } from "./plan.ts";

/** Runs a command in a directory and returns its stdout. Tests pass a fake. */
export type Exec = (command: string, args: string[], cwd: string) => string;

export const exec: Exec = (command, args, cwd) =>
	execFileSync(command, args, {
		cwd,
		encoding: "utf8",
		stdio: ["ignore", "pipe", "inherit"],
	});

export interface ApplyOptions {
	root: string;
	exec: Exec;
	/** The branch pull requests target. */
	base: string;
}

const DISCLOSURE =
	"Opened by the catalog sync (ADR-0008), an automated job. A person reviews and merges it.";

/** Rewrites front matter fields of an entry file; `undefined` removes the field. */
export function setFields(
	text: string,
	fields: Record<string, string | undefined>,
): string {
	const end = text.indexOf("\n---", 4);
	const head = text.slice(0, end);
	const rest = text.slice(end);
	const lines = head.split("\n").flatMap((line) => {
		const key = /^([A-Za-z][\w-]*):/.exec(line)?.[1];
		if (key === undefined || !(key in fields)) return [line];
		const value = fields[key];
		return value === undefined ? [] : [`${key}: ${value}`];
	});
	return lines.join("\n") + rest;
}

function branchName(...parts: string[]): string {
	return `catalog-sync/${parts.join("-").replace(/[^A-Za-z0-9._-]+/g, "-")}`;
}

function changeName(branch: string): string {
	return branch.replace(/^catalog-sync\//, "catalog-sync-").toLowerCase();
}

/** Applies `bump` and `return-to-use`; returns one log line per action it handled. */
export function apply(actions: Action[], options: ApplyOptions): string[] {
	const { root, base } = options;
	const run = (command: string, ...args: string[]) =>
		options.exec(command, args, root);
	const log: string[] = [];
	const todo = actions.filter(
		(action) => action.kind === "bump" || action.kind === "return-to-use",
	);
	if (todo.length === 0) return log;
	run("git", "fetch", "--quiet", "origin", base);

	for (const action of todo) {
		if (action.kind !== "bump" && action.kind !== "return-to-use") continue;
		const target = action.kind === "bump" ? action.to : action.release;
		const branch = branchName(action.entry, target);
		const open = run(
			"gh",
			"pr",
			"list",
			"--head",
			branch,
			"--state",
			"open",
			"--json",
			"url",
			"--jq",
			".[0].url // empty",
		).trim();
		if (open !== "") {
			log.push(`skip  ${action.entry}: ${open} is already open`);
			continue;
		}

		run("git", "checkout", "--quiet", "-B", branch, `origin/${base}`);
		const path = join(root, action.file);
		const text = readFileSync(path, "utf8");
		let title: string;
		let summary: string;
		if (action.kind === "bump") {
			writeFileSync(path, setFields(text, { pin: action.to }));
			if (action.package && action.version) {
				run("pnpm", "-r", "update", `${action.package}@${action.version}`);
			}
			title = `Move ${action.entry} to ${action.to}`;
			summary = `Moves the \`${action.entry}\` catalog entry from \`${action.from}\` to upstream's latest release, \`${action.to}\`${action.package ? `, and the \`${action.package}\` dependency to \`${action.version}\` in every manifest and the lockfile` : ""}.`;
		} else {
			writeFileSync(
				path,
				setFields(text, {
					relationship: "use",
					pin: action.release,
					fork: undefined,
				}),
			);
			title = `Return ${action.entry} to upstream ${action.release}`;
			summary = `Every change in our fork of \`${action.entry}\` is now in upstream's \`${action.release}\`, so the entry goes back to \`use\`, pinned to that release, and no longer names the fork.`;
		}
		run(
			"node",
			"skills/write-spec/scripts/new-change.ts",
			changeName(branch),
			"--impact",
			"none",
			"--description",
			`Tool tier, \`catalog/\`. ${summary} No requirement changes.`,
		);
		run("git", "add", "-A");
		run("git", "commit", "--quiet", "-m", `${title}\n\n${DISCLOSURE}`);
		run("git", "push", "--quiet", "--force", "-u", "origin", branch);
		const url = run(
			"gh",
			"pr",
			"create",
			"--base",
			base,
			"--head",
			branch,
			"--title",
			title,
			"--body",
			`${summary}\n\nThe checks on this pull request run the tests of every module that depends on it.\n\n${DISCLOSURE}`,
		).trim();
		log.push(`opened  ${action.entry}: ${url}`);
	}
	run("git", "checkout", "--quiet", "--detach", `origin/${base}`);
	return log;
}
