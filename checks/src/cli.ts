import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { loadRepo } from "./load.ts";
import type { Finding } from "./repo.ts";
import { checkBoundaries } from "./rules/boundaries.ts";
import { checkCatalog } from "./rules/catalog.ts";
import { checkChanges } from "./rules/changes.ts";
import { checkDrift } from "./rules/drift.ts";
import { checkProof } from "./rules/proof.ts";
import { checkSpec } from "./rules/spec.ts";

const COMMANDS = ["spec", "boundaries", "proof", "changes", "drift", "catalog"];
const OPTIONS = ["--root", "--base", "--upstream", "--reports", "--format"];

const USAGE = `usage: check <command...> [options]

commands
  spec         spec and persona format (S1-S3, P5, U1, U2)
  boundaries   tier-boundary lint (B1-B3)
  proof        requirement-to-test tags, from JUnit reports (P1-P3)
  changes      change file and its declared spec impact (C1, C2)
  drift        in a fork of an app: edits to upstream files and their records (D1-D3)
  catalog      catalog entries: fields, pins, access, licenses, forks (E1-E5)
  all          everything above

options
  --base <ref>      branch or commit that \`changes\` compares against (default: origin/main, then main)
  --upstream <ref>  what \`drift\` compares a fork against (default: upstream/main, when .customizations/ exists)
  --reports <dir>   where \`proof\` looks for JUnit XML (default: .reports/junit)
  --format <fmt>    text (default) or json
  --root <dir>      repository root (default: the current directory when it has a SPEC.md, else the repository this CLI lives in)
`;

export interface RunResult {
	code: number;
	stdout: string;
}

interface Skipped {
	command: string;
	reason: string;
}

function location(finding: Finding): string {
	if (!finding.file) return "";
	return finding.line ? `${finding.file}:${finding.line}` : finding.file;
}

/** Runs the checks. Exit code 0 is a pass, 1 means at least one error, 2 is a usage mistake. */
export function run(argv: string[], defaultRoot: string): RunResult {
	const commands: string[] = [];
	const options: Record<string, string> = {};
	for (let i = 0; i < argv.length; i++) {
		const arg = argv[i];
		if (OPTIONS.includes(arg) && argv[i + 1] !== undefined) {
			options[arg] = argv[++i];
		} else if (arg === "all") {
			commands.push(...COMMANDS);
		} else if (COMMANDS.includes(arg)) {
			commands.push(arg);
		} else {
			return { code: 2, stdout: `unknown argument: ${arg}\n\n${USAGE}` };
		}
	}
	const format = options["--format"] ?? "text";
	if (commands.length === 0 || !["text", "json"].includes(format)) {
		return { code: 2, stdout: USAGE };
	}

	const repo = loadRepo(resolve(options["--root"] ?? defaultRoot));
	const ran = COMMANDS.filter((command) => commands.includes(command));
	const findings: Finding[] = [];
	const skipped: Skipped[] = [];

	for (const command of ran) {
		if (command === "spec") findings.push(...checkSpec(repo));
		if (command === "boundaries") findings.push(...checkBoundaries(repo));
		if (command === "proof") {
			findings.push(
				...checkProof(repo, options["--reports"] ?? ".reports/junit"),
			);
		}
		if (command === "changes") {
			const result = checkChanges(repo, options["--base"]);
			findings.push(...result.findings);
			if (result.skipped) skipped.push({ command, reason: result.skipped });
		}
		if (command === "catalog") findings.push(...checkCatalog(repo));
		if (command === "drift") {
			const result = checkDrift(repo, options["--upstream"]);
			findings.push(...result.findings);
			if (result.skipped) skipped.push({ command, reason: result.skipped });
		}
	}

	const errors = findings.filter((finding) => finding.level === "error").length;
	const warnings = findings.length - errors;
	const code = errors > 0 ? 1 : 0;

	if (format === "json") {
		const report = {
			ok: errors === 0,
			errors,
			warnings,
			ran,
			skipped,
			findings,
		};
		return { code, stdout: `${JSON.stringify(report, null, 2)}\n` };
	}
	const lines = findings.map((finding) =>
		[
			finding.level,
			finding.rule,
			location(finding),
			finding.requirement,
			finding.message,
		]
			.filter((part) => part)
			.join("  "),
	);
	for (const skip of skipped)
		lines.push(`skipped  ${skip.command}: ${skip.reason}`);
	lines.push(
		`${errors === 0 ? "pass" : "fail"}: ${errors} error(s), ${warnings} warning(s) from ${ran.join(", ")}`,
	);
	return { code, stdout: `${lines.join("\n")}\n` };
}

if (import.meta.main) {
	// In an app's own repository the CLI runs from the pinned platform checkout, so the root is where it was called.
	const here = process.cwd();
	const result = run(
		process.argv.slice(2),
		existsSync(join(here, "SPEC.md"))
			? here
			: resolve(import.meta.dirname, "../.."),
	);
	process.stdout.write(result.stdout);
	process.exitCode = result.code;
}
