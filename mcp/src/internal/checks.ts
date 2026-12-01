// Runs the check CLI as a child process and returns its JSON report.
import { execFile } from "node:child_process";
import { resolve } from "node:path";
import { ToolError } from "./repository.ts";

/** The check CLI's commands. Nothing else is ever passed to it from a tool call. */
export const CHECK_COMMANDS = [
	"spec",
	"boundaries",
	"proof",
	"changes",
	"drift",
	"all",
];
export const DEFAULT_COMMANDS = ["spec", "boundaries"];

// The server ships in the same checkout as the check CLI: this repository, or `.platform/` inside an app.
const CLI = resolve(import.meta.dirname, "../../../checks/src/cli.ts");
const TIMEOUT_MS = 120_000;

export interface CheckReport {
	passed: boolean;
	exit_code: number;
	errors: number;
	warnings: number;
	ran: string[];
	skipped: unknown[];
	findings: unknown[];
}

export function runChecks(
	root: string,
	commands: string[],
): Promise<CheckReport> {
	const args = [CLI, ...commands, "--format", "json", "--root", root];
	return new Promise((done, fail) => {
		execFile(
			process.execPath,
			args,
			{ cwd: root, timeout: TIMEOUT_MS, maxBuffer: 64 * 1024 * 1024 },
			(error, stdout, stderr) => {
				// Exit code 1 means the checks ran and found errors; the report is still on stdout.
				const code = error ? error.code : 0;
				if (code !== 0 && code !== 1) {
					fail(
						new ToolError(
							`The check CLI did not finish (${error?.message.trim()}). ${stderr.trim()}`.trim(),
						),
					);
					return;
				}
				try {
					const report = JSON.parse(stdout);
					done({
						passed: report.ok,
						exit_code: code,
						errors: report.errors,
						warnings: report.warnings,
						ran: report.ran,
						skipped: report.skipped,
						findings: report.findings,
					});
				} catch {
					fail(
						new ToolError(
							`The check CLI did not print a JSON report: ${stdout.trim() || stderr.trim()}`,
						),
					);
				}
			},
		);
	});
}
