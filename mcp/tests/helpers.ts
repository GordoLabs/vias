import assert from "node:assert/strict";
import { mkdirSync, symlinkSync } from "node:fs";
import { join } from "node:path";
import type { TestContext } from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import {
	type Files,
	makeRoot,
	persona,
	requirement,
	spec,
} from "../../checks/tests/helpers.ts";
import { build, vias } from "../../checks/tests/vias.ts";

export function decision(id: string, title: string): string {
	return `# ${id}: ${title}\n\n**Status:** accepted (2026-11-30)\n\n## Context\n\nContext of ${id}.\n\n## Decision\n\nDecision of ${id}.\n`;
}

export function skill(name: string, tiers: string): string {
	return `---\nname: ${name}\ndescription: Does ${name}. Use when ${name} is needed.\nmetadata:\n  tiers: ${tiers}\n  priority: P0\n---\n\n# ${name}\n\nStep one of ${name}.\n`;
}

/** A small platform repository: one Core module, one pack, a decision, two personas and two skills. */
export const platform: Files = {
	"personas/USER.md": persona("USER"),
	"personas/BUILDER.md": `---\nid: BUILDER\nname: Builder\nconfidence: observed\n---\n**Who:** A person building an app.\n**Wants:** To ship without rebuilding sign-in.\n`,
	"core/auth/SPEC.md": spec(
		"AUTH",
		requirement(
			"AUTH-R001",
			{ Persona: "USER, BUILDER", Why: "ADR-0001" },
			"A request with a live session resolves to its user.",
		),
		requirement(
			"AUTH-R002",
			{
				Kind: "performance",
				Status: "proposed",
				Budget: "p95 response under 300 ms, 50 concurrent users",
			},
			"",
		),
	),
	"packs/ops/SPEC.md": spec("OPS", requirement("OPS-R001")),
	"docs/adr/README.md": "# Decision records\n",
	"docs/adr/0001-sessions-are-cookies.md": decision(
		"ADR-0001",
		"Sessions are cookies",
	),
	"skills/README.md": "# Skills\n",
	"skills/orient/SKILL.md": skill("orient", "core, pack, app, tool"),
	"skills/add-field/SKILL.md": skill("add-field", "app"),
};

export function makePlatform(extra: Files = {}): string {
	return makeRoot({ ...platform, ...extra });
}

/** An app's repository: its own spec, persona and decision, the platform pinned under `.platform/`, and the links into it. */
export function makeApp(): string {
	const pinned = Object.fromEntries(
		Object.entries(platform).map(([path, content]) => [
			`.platform/${path}`,
			content,
		]),
	);
	const root = makeRoot({
		...pinned,
		"SPEC.md": `---\nmodule: tracker\nprefix: TRACK\n---\n# Tracker spec\n\n## Issues\n\n${requirement("TRACK-R001", { Persona: "TRIAGER, USER", Why: "ADR-0004" })}`,
		"personas/TRIAGER.md": persona("TRIAGER"),
		"docs/adr/0004-issues-have-one-assignee.md": decision(
			"ADR-0004",
			"Issues have one assignee",
		),
	});
	mkdirSync(join(root, ".platform/checks"));
	// "dir": on Windows a link to a directory must say so.
	symlinkSync(".platform/skills", join(root, "skills"), "dir");
	symlinkSync(".platform/checks", join(root, "checks"), "dir");
	return root;
}

/** A real MCP client that started `vias mcp` for `root` over stdio, closed when the test ends. */
export async function connect(
	t: TestContext,
	root: string,
	options: { cwd?: string; args?: string[] } = {},
): Promise<Client> {
	build();
	const client = new Client({ name: "test", version: "0.0.0" });
	t.after(() => client.close());
	await client.connect(
		new StdioClientTransport({
			command: vias,
			args: ["mcp", ...(options.args ?? ["--root", root])],
			cwd: options.cwd,
		}),
	);
	return client;
}

interface Result {
	content: { type: string; text: string }[];
	structuredContent?: Record<string, unknown>;
	isError?: boolean;
}

async function call(
	client: Client,
	name: string,
	args: Record<string, unknown>,
): Promise<Result> {
	return (await client.callTool({ name, arguments: args })) as Result;
}

/** Calls a tool that must succeed and returns its data, checking the text content says the same thing. */
export async function ask(
	client: Client,
	name: string,
	args: Record<string, unknown> = {},
	// biome-ignore lint/suspicious/noExplicitAny: tests read fields off JSON whose shape they then assert
): Promise<any> {
	const result = await call(client, name, args);
	assert.notEqual(result.isError, true, result.content[0]?.text);
	assert.equal(result.content[0].type, "text");
	assert.deepEqual(
		JSON.parse(result.content[0].text),
		result.structuredContent,
	);
	return result.structuredContent;
}

/** Calls a tool that must refuse and returns the message. */
export async function refusal(
	client: Client,
	name: string,
	args: Record<string, unknown> = {},
): Promise<string> {
	const result = await call(client, name, args);
	assert.equal(result.isError, true, `${name} should have refused`);
	assert.equal(result.structuredContent, undefined);
	return result.content[0].text;
}
