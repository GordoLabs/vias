// Runs the `vias` binary as a program, the way a person, the git hook and CI
// do. Each check command has a function that runs it on a repository and
// returns its findings as data, from `--format json`.
import { execFileSync, spawnSync } from "node:child_process";
import { join, resolve } from "node:path";

export interface Finding {
	rule: string;
	level: "error" | "warning";
	message: string;
	file?: string;
	line?: number;
	requirement?: string;
}

export interface Report {
	ok: boolean;
	errors: number;
	warnings: number;
	ran: string[];
	skipped: { command: string; reason: string }[];
	findings: Finding[];
}

export interface Outcome {
	findings: Finding[];
	skipped?: string;
}

export const crate = resolve(import.meta.dirname, "..");
const exe = process.platform === "win32" ? ".exe" : "";

/** The binary under test: `VIAS_BIN` (a release build, say), or this checkout's debug build. */
export const vias =
	process.env.VIAS_BIN ?? join(crate, "target", "debug", `vias${exe}`);

let built = false;
/** Builds the binary once per test file, unless one was given. */
export function build(): void {
	if (built || process.env.VIAS_BIN) return;
	execFileSync(
		"cargo",
		[
			"build",
			"--quiet",
			"--locked",
			"--manifest-path",
			join(crate, "Cargo.toml"),
		],
		{
			stdio: ["ignore", "inherit", "inherit"],
		},
	);
	built = true;
}

export interface RunResult {
	code: number;
	stdout: string;
	stderr: string;
}

/** Runs `vias <args>` in `cwd` and returns its exit code and output. */
export function run(args: string[], cwd?: string): RunResult {
	build();
	const result = spawnSync(vias, args, {
		cwd,
		encoding: "utf8",
		maxBuffer: 64 * 1024 * 1024,
	});
	if (result.error) throw result.error;
	return {
		code: result.status ?? -1,
		stdout: result.stdout,
		stderr: result.stderr,
	};
}

/** Runs `vias check <args> --root <root> --format json` and returns its report. */
export function report(root: string, ...args: string[]): Report {
	const result = run(["check", ...args, "--root", root, "--format", "json"]);
	if (result.code !== 0 && result.code !== 1) {
		throw new Error(
			`vias check ${args.join(" ")} exited ${result.code}: ${result.stdout}${result.stderr}`,
		);
	}
	return JSON.parse(result.stdout);
}

function outcome(root: string, ...args: string[]): Outcome {
	const { findings, skipped } = report(root, ...args);
	return skipped.length === 0
		? { findings }
		: { findings, skipped: skipped[0].reason };
}

export const checkSpec = (root: string) => report(root, "spec").findings;
export const checkBoundaries = (root: string) =>
	report(root, "boundaries").findings;
export const checkCatalog = (root: string) => report(root, "catalog").findings;
export const checkProof = (root: string, reports: string) =>
	report(root, "proof", "--reports", reports).findings;
export const checkChanges = (root: string, base?: string) =>
	outcome(root, "changes", ...(base === undefined ? [] : ["--base", base]));
export const checkDrift = (root: string, upstream?: string) =>
	outcome(
		root,
		"drift",
		...(upstream === undefined ? [] : ["--upstream", upstream]),
	);
