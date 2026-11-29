import { execFileSync } from "node:child_process";
import { asList, parseFrontmatter } from "../frontmatter.ts";
import type { Repo } from "../load.ts";
import { type Finding, read } from "../repo.ts";
import {
	fingerprint,
	parseSpec,
	REQUIREMENT_ID,
	type Requirement,
} from "../spec.ts";

const IMPACTS = ["none", "editorial", "adds", "updates", "removes"];

export interface ChangesResult {
	findings: Finding[];
	/** Set when the rules could not run, with the reason. */
	skipped?: string;
}

interface Declaration {
	file: string;
	impacts: string[];
	requirements: string[];
}

export function git(root: string, args: string[]): string | undefined {
	try {
		return execFileSync("git", args, {
			cwd: root,
			encoding: "utf8",
			stdio: ["ignore", "pipe", "ignore"],
			maxBuffer: 64 * 1024 * 1024,
		});
	} catch {
		return undefined;
	}
}

/** Paths that differ between the merge base and the working tree, with `A`, `M` or `D`. */
export function changedFiles(
	root: string,
	mergeBase: string,
): Map<string, string> {
	const changed = new Map<string, string>();
	const diff = git(root, [
		"diff",
		"--name-status",
		"--no-renames",
		"--relative",
		"-z",
		mergeBase,
	]);
	const parts = (diff ?? "").split("\0");
	for (let i = 0; i + 1 < parts.length; i += 2) {
		changed.set(parts[i + 1], parts[i][0]);
	}
	const untracked = git(root, [
		"ls-files",
		"--others",
		"--exclude-standard",
		"-z",
	]);
	for (const path of (untracked ?? "").split("\0")) {
		if (path !== "") changed.set(path, "A");
	}
	return changed;
}

function byId(
	text: string | undefined,
	file: string,
): Map<string, Requirement> {
	const requirements =
		text === undefined ? [] : parseSpec(text, file).requirements;
	return new Map(requirements.map((req) => [req.id, req]));
}

/** Rule C1: the change adds exactly one change file with a valid declaration. */
function readDeclaration(
	repo: Repo,
	changed: Map<string, string>,
	findings: Finding[],
): Declaration | undefined {
	const added = [...changed]
		.filter(
			([path, status]) => status === "A" && /^\.changes\/[^/]+\.md$/.test(path),
		)
		.map(([path]) => path);
	if (added.length !== 1) {
		findings.push({
			rule: "C1",
			level: "error",
			message:
				added.length === 0
					? "the change adds no change file under .changes/"
					: `the change adds ${added.length} change files (${added.join(", ")}); expected exactly one`,
		});
		return undefined;
	}

	const file = added[0];
	const before = findings.length;
	const c1 = (message: string) =>
		findings.push({ rule: "C1", level: "error", message, file });
	const front = parseFrontmatter(read(repo.root, file) ?? "");
	if (!front) {
		c1("change file must start with front matter that sets `spec-impact`");
		return undefined;
	}
	const impacts = asList(front.data["spec-impact"]);
	const requirements = asList(front.data.requirements);
	if (impacts.length === 0) c1("missing `spec-impact`");
	for (const impact of impacts) {
		if (!IMPACTS.includes(impact)) {
			c1(`\`spec-impact: ${impact}\` is not one of ${IMPACTS.join(", ")}`);
		}
	}
	if (
		impacts.length > 1 &&
		(impacts.includes("none") || impacts.includes("editorial"))
	) {
		c1("`none` and `editorial` cannot be combined with another spec-impact");
	}
	for (const id of requirements) {
		if (!REQUIREMENT_ID.test(id))
			c1(`\`${id}\` in \`requirements\` is not a requirement ID`);
	}
	if (front.body.trim() === "")
		c1("change file needs a one-line description below the front matter");
	return findings.length === before
		? { file, impacts, requirements }
		: undefined;
}

/** Rule C2: the declaration matches what happened to the requirements in each SPEC.md. */
function compareToDiff(
	repo: Repo,
	mergeBase: string,
	changed: Map<string, string>,
	declared: Declaration,
	findings: Finding[],
): void {
	const added = new Set<string>();
	const edited = new Set<string>();
	const removed = new Set<string>();
	const specFiles = new Set(repo.specs.map((spec) => spec.file));

	for (const [path, status] of changed) {
		const isSpec =
			specFiles.has(path) ||
			/^((core|packs|tenants)\/[^/]+|checks|mcp|builder)\/SPEC\.md$/.test(path);
		if (!isSpec) continue;
		const base = byId(
			status === "A"
				? undefined
				: git(repo.root, ["show", `${mergeBase}:./${path}`]),
			path,
		);
		const head = byId(status === "D" ? undefined : read(repo.root, path), path);
		for (const [id, req] of head) {
			const previous = base.get(id);
			if (!previous) added.add(id);
			else if (fingerprint(previous) !== fingerprint(req)) edited.add(id);
		}
		for (const id of base.keys()) {
			if (!head.has(id)) removed.add(id);
		}
	}

	const c2 = (message: string, requirement?: string) =>
		findings.push({
			rule: "C2",
			level: "error",
			message,
			file: declared.file,
			requirement,
		});
	const impacts = new Set(declared.impacts);
	const listed = new Set(declared.requirements);
	const actual: [string, Set<string>, string][] = [
		["adds", added, "added to"],
		["updates", edited, "edited in"],
		["removes", removed, "deleted from"],
	];

	if (impacts.has("editorial")) {
		// Wording changed, meaning did not: edits are expected, adds and removes are not.
		actual[1][0] = "editorial";
	}
	for (const [impact, ids, verb] of actual) {
		if (ids.size > 0 && !impacts.has(impact)) {
			const hint =
				impacts.has("none") || impacts.has("editorial")
					? ""
					: `; add \`${impact}\``;
			c2(
				`${[...ids].join(", ")} ${ids.size === 1 ? "was" : "were"} ${verb} SPEC.md, but spec-impact is \`${declared.impacts.join(", ")}\`${hint}`,
			);
		}
		if (ids.size === 0 && impacts.has(impact) && impact !== "editorial") {
			c2(
				`spec-impact declares \`${impact}\`, but no requirement was ${verb} a SPEC.md`,
			);
		}
	}

	const touched = new Set([...added, ...edited, ...removed]);
	for (const id of touched) {
		if (!listed.has(id))
			c2("changed in SPEC.md but not listed under `requirements`", id);
	}
	for (const id of listed) {
		if (!touched.has(id))
			c2("listed under `requirements` but not changed in any SPEC.md", id);
	}
}

/**
 * Rules C1 and C2, comparing the working tree against the point where it
 * branched from `base`. With no explicit base it tries origin/main, then main,
 * and skips when there is nothing to compare against.
 */
export function checkChanges(repo: Repo, base?: string): ChangesResult {
	const findings: Finding[] = [];
	if (
		git(repo.root, ["rev-parse", "--verify", "--quiet", "HEAD"]) === undefined
	) {
		return {
			findings,
			skipped: "no commits yet, so there is no base to compare against",
		};
	}
	const candidates = base ? [base] : ["origin/main", "main"];
	const resolved = candidates.find(
		(ref) =>
			git(repo.root, [
				"rev-parse",
				"--verify",
				"--quiet",
				`${ref}^{commit}`,
			]) !== undefined,
	);
	const mergeBase =
		resolved && git(repo.root, ["merge-base", resolved, "HEAD"])?.trim();
	if (!mergeBase) {
		if (!base)
			return {
				findings,
				skipped: "no base branch found (tried origin/main, main)",
			};
		findings.push({
			rule: "C1",
			level: "error",
			message: `cannot compare against base \`${base}\`: not a commit that shares history with HEAD`,
		});
		return { findings };
	}

	const changed = changedFiles(repo.root, mergeBase);
	if (changed.size === 0) {
		return { findings, skipped: `no changes relative to ${resolved}` };
	}
	const declared = readDeclaration(repo, changed, findings);
	if (declared) compareToDiff(repo, mergeBase, changed, declared, findings);
	return { findings };
}
