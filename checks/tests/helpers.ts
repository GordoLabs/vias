import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import type { Finding } from "./vias.ts";

export type Files = Record<string, string>;

export function write(root: string, files: Files): void {
	for (const [path, content] of Object.entries(files)) {
		mkdirSync(dirname(join(root, path)), { recursive: true });
		writeFileSync(join(root, path), content);
	}
}

export function remove(root: string, path: string): void {
	rmSync(join(root, path), { recursive: true });
}

/** Writes the files into a fresh temporary directory and returns its path. */
export function makeRoot(files: Files): string {
	const root = mkdtempSync(join(tmpdir(), "checks-"));
	write(root, files);
	return root;
}

/** A repository to run the checks on: its root, with the files written. */
export function makeRepo(files: Files): string {
	return makeRoot(files);
}

export function git(root: string, ...args: string[]): void {
	const identity = [
		"-c",
		"user.name=test",
		"-c",
		"user.email=test@example.com",
	];
	execFileSync("git", [...identity, ...args], { cwd: root, stdio: "ignore" });
}

/** A git repository with the files committed on `main`. */
export function makeGitRoot(files: Files): string {
	const root = makeRoot(files);
	git(root, "init", "-q", "-b", "main");
	git(root, "add", "-A");
	git(root, "commit", "-q", "-m", "base");
	return root;
}

/** The rule IDs that fired, sorted, so a test can assert on exactly which rules failed. */
export function rules(findings: Finding[]): string[] {
	return findings.map((finding) => finding.rule).sort();
}

export function persona(id: string, extra = ""): string {
	return `---\nid: ${id}\nname: ${id}\nconfidence: assumed\n${extra}---\n**Who:** Someone.\n**Wants:** Something.\n`;
}

export function spec(prefix: string, ...requirements: string[]): string {
	return `---\nprefix: ${prefix}\n---\n# Spec\n\n## Section\n\n${requirements.join("\n")}`;
}

export function requirement(
	id: string,
	fields: Record<string, string> = {},
	statement = "It does the thing.",
): string {
	const all: Record<string, string> = {
		Persona: "USER",
		Outcome: "A user can do the thing.",
		Kind: "behavior",
		Status: "active",
		...fields,
	};
	const lines = Object.entries(all)
		.filter(([, value]) => value !== "")
		.map(([key, value]) => `**${key}:** ${value}`);
	return `### ${id}: Title of ${id}\n${lines.join("\n")}\n\n${statement}\n`;
}

export function junit(...cases: string[]): string {
	return `<?xml version="1.0" encoding="utf-8"?>\n<testsuites>\n<testsuite name="suite">\n${cases.join("\n")}\n</testsuite>\n</testsuites>\n`;
}

export function testcase(
	name: string,
	options: { file?: string; body?: string } = {},
): string {
	const file = options.file ? ` file="${options.file}"` : "";
	return `<testcase name="${name}" classname="test"${file}>${options.body ?? ""}</testcase>`;
}

/** The smallest repository that passes every check: one core module, one persona. */
export const minimal: Files = {
	"personas/USER.md": persona("USER"),
	"core/auth/SPEC.md": spec("AUTH", requirement("AUTH-R001")),
};
