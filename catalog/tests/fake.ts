import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import type { Exec } from "../src/apply.ts";
import { type Entry, parseEntry } from "../src/entries.ts";
import type { Gh } from "../src/github.ts";

/** A fake `gh api`: each REST path maps to a JSON value, or to a string for a raw file. Anything else is a 404. */
export function fakeGh(responses: Record<string, unknown>): Gh {
	return (args) => {
		const path = args[args.length - 1];
		if (!(path in responses)) throw new Error(`404 ${path}`);
		const value = responses[path];
		return typeof value === "string" ? value : JSON.stringify(value);
	};
}

/** Records every command; answers from `replies` by the command line's start, else empty. */
export function fakeExec(replies: Record<string, string> = {}): {
	exec: Exec;
	calls: string[];
} {
	const calls: string[] = [];
	const exec: Exec = (command, args) => {
		const line = [command, ...args].join(" ");
		calls.push(line);
		const key = Object.keys(replies).find((prefix) => line.startsWith(prefix));
		return key ? replies[key] : "";
	};
	return { exec, calls };
}

export function entryText(fields: Record<string, string>): string {
	const lines = Object.entries(fields)
		.filter(([, value]) => value !== "")
		.map(([key, value]) => `${key}: ${value}`);
	return `---\n${lines.join("\n")}\n---\n\nUsed by core/auth.\n`;
}

export function entry(fields: Record<string, string>): Entry {
	const parsed = parseEntry(
		`catalog/entries/${fields.id}.md`,
		entryText(fields),
	);
	if (!parsed) throw new Error("entry did not parse");
	return parsed;
}

export function makeRoot(files: Record<string, string>): string {
	const root = mkdtempSync(join(tmpdir(), "catalog-"));
	for (const [path, content] of Object.entries(files)) {
		mkdirSync(dirname(join(root, path)), { recursive: true });
		writeFileSync(join(root, path), content);
	}
	return root;
}

export const library: Record<string, string> = {
	id: "better-auth",
	kind: "library",
	origin: "open-source",
	repository: "https://github.com/better-auth/better-auth",
	pin: "v1.7.28",
	license: "MIT",
	access: "public",
	relationship: "use",
	package: "npm:better-auth",
	contributing:
		"https://github.com/better-auth/better-auth/blob/main/CONTRIBUTING.md",
	agreement: "none",
	automated: "allowed",
};

export const FORK = "https://github.com/GordoLabs/better-auth";

export const contributed: Record<string, string> = {
	...library,
	relationship: "contribute",
	fork: FORK,
	pin: "0123456789abcdef0123456789abcdef01234567",
	package: "",
};

/** GitHub as it looks when the fork is in order and holds upstream's latest release. */
export function healthyFork(extra: Record<string, unknown> = {}) {
	return {
		"repos/better-auth/better-auth/releases/latest": { tag_name: "v1.7.29" },
		"repos/GordoLabs/better-auth": {
			full_name: "GordoLabs/better-auth",
			private: false,
			visibility: "public",
			default_branch: "main",
			license: { spdx_id: "MIT" },
			parent: { full_name: "better-auth/better-auth" },
		},
		"repos/GordoLabs/better-auth/commits/0123456789abcdef0123456789abcdef01234567":
			{ sha: "0123456789abcdef0123456789abcdef01234567" },
		"repos/better-auth/better-auth/compare/v1.7.29...GordoLabs:main": {
			status: "ahead",
		},
		...extra,
	};
}

export function record(upstream: string): string {
	return `---\nfiles: [src/session.ts]\n---\n\n**Why:** Sessions need a hook.\n**Reapply:** Keep the hook.\n${upstream}\n`;
}
