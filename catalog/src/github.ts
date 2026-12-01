// The sync's only door to GitHub: the `gh` CLI. Tests pass a fake.
import { execFileSync } from "node:child_process";

/** Runs `gh` with the arguments and returns its stdout. Throws when gh exits non-zero. */
export type Gh = (args: string[]) => string;

export const gh: Gh = (args) =>
	execFileSync("gh", args, {
		encoding: "utf8",
		stdio: ["ignore", "pipe", "pipe"],
		maxBuffer: 16 * 1024 * 1024,
	});

/** GET a REST path and parse the JSON, or undefined when it fails (404, no access). */
export function api<T>(run: Gh, path: string): T | undefined {
	try {
		return JSON.parse(run(["api", path])) as T;
	} catch {
		return undefined;
	}
}

/** GET a file's raw contents, or undefined when it does not exist. */
export function raw(run: Gh, path: string): string | undefined {
	try {
		return run(["api", "-H", "Accept: application/vnd.github.raw", path]);
	} catch {
		return undefined;
	}
}

export interface RepoInfo {
	full_name: string;
	private: boolean;
	visibility?: string;
	default_branch: string;
	license: { spdx_id: string } | null;
	parent?: { full_name: string };
}

export interface Release {
	tag_name: string;
}

export interface PullRequest {
	html_url: string;
	state: string;
	merged_at: string | null;
	merge_commit_sha: string | null;
}

export interface Comparison {
	/** Relative to the base: `ahead` or `identical` means head contains base. */
	status: "ahead" | "behind" | "diverged" | "identical";
}

export interface ContentItem {
	name: string;
	path: string;
	type: string;
}
