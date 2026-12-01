import assert from "node:assert/strict";
import { resolve } from "node:path";
import { test } from "node:test";
import { run } from "../../../checks/tests/vias.ts";
import { connect, makeApp } from "../helpers.ts";

const repoRoot = resolve(import.meta.dirname, "../../..");

const TOOLS = [
	"list_modules",
	"get_spec",
	"get_requirement",
	"list_decisions",
	"get_decision",
	"list_personas",
	"list_skills",
	"get_skill",
	"run_checks",
];

test("[MCP-R009] a client that starts the server over stdio sees every tool described", async (t) => {
	const client = await connect(t, repoRoot);

	const { tools } = await client.listTools();
	assert.deepEqual(
		tools.map((tool) => tool.name),
		TOOLS,
	);
	for (const tool of tools) {
		assert.ok((tool.description ?? "").length > 80, tool.name);
		assert.equal(tool.inputSchema.type, "object", tool.name);
		// Everything but run_checks is marked as only reading.
		assert.equal(
			tool.annotations?.readOnlyHint,
			tool.name !== "run_checks",
			tool.name,
		);
	}
	assert.match(client.getInstructions() ?? "", /list_modules/);

	// This repository, read through the spawned server.
	const result = await client.callTool({ name: "list_modules", arguments: {} });
	const data = result.structuredContent as {
		layout: string;
		modules: { name: string; tier: string; dir: string }[];
	};
	assert.equal(data.layout, "platform");
	assert.deepEqual(
		data.modules.find((module) => module.name === "mcp"),
		{
			...data.modules.find((module) => module.name === "mcp"),
			tier: "tool",
			dir: "mcp",
		},
	);
});

test("[MCP-R009] with no --root the server answers for the directory it was started in", async (t) => {
	const client = await connect(t, "", { cwd: makeApp(), args: [] });

	const result = await client.callTool({
		name: "get_spec",
		arguments: { module: "." },
	});
	const data = result.structuredContent as {
		module: { name: string; tier: string };
	};
	assert.equal(data.module.name, "tracker");
	assert.equal(data.module.tier, "app");
});

test("[MCP-R009] a mistaken command line is refused on stderr, leaving stdout to the protocol", () => {
	for (const args of [
		["mcp", "--root"],
		["mcp", "--root", "/no/such/dir"],
		["mcp", "extra"],
	]) {
		const result = run(args);
		assert.equal(result.code, 2, args.join(" "));
		assert.equal(result.stdout, "");
		assert.match(result.stderr, /usage: vias mcp|not a directory/);
	}
});
