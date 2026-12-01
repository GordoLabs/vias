import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { before, test } from "node:test";
import {
	build,
	connect,
	contract,
	environment,
	generator,
	home,
	run,
} from "../helpers.ts";

before(build);

const TOOLS = ["list_notes", "create_note", "get_note", "set_pinned"];
const COMMANDS = ["list-notes", "create-note", "get-note", "set-pinned"];

test("[AGENT-R001] every operation of the contract is one tool and one command, and x-agent: false is left out", async (t) => {
	const sessionFile = join(home(t), "session.json");

	const commands = await run(["commands"], environment(sessionFile));
	assert.equal(commands.code, 0);
	const listed = (
		commands.json as { commands: { command: string; tool: string }[] }
	).commands;
	assert.deepEqual(
		listed.map((each) => each.command),
		COMMANDS,
	);
	assert.deepEqual(
		listed.map((each) => each.tool),
		TOOLS,
	);

	const client = await connect(t, sessionFile);
	const { tools } = await client.listTools();
	assert.deepEqual(
		tools.map((each) => each.name),
		TOOLS,
	);
	// The liveness probe is marked x-agent: false.
	assert.ok(!tools.some((each) => each.name === "health"));
	assert.equal((await run(["health"], environment(sessionFile))).code, 2);

	const help = await run(["help"], environment(sessionFile));
	for (const command of COMMANDS)
		assert.match(help.stdout, new RegExp(command));
	assert.match(
		help.stdout,
		/create-note --title <title> \[--body <body>\] \[--color <yellow\|blue\|green>\]/,
	);
	assert.match(
		client.getInstructions() ?? "",
		/Pinning a note is the person's decision/,
	);
});

test("[AGENT-R001] a read is marked read-only and a write is not", async (t) => {
	const client = await connect(t, join(home(t), "session.json"));
	const { tools } = await client.listTools();
	const hint = (name: string) =>
		tools.find((each) => each.name === name)?.annotations?.readOnlyHint;
	assert.equal(hint("list_notes"), true);
	assert.equal(hint("get_note"), true);
	assert.equal(hint("create_note"), false);
	assert.equal(hint("set_pinned"), false);
	const setPinned = tools.find((each) => each.name === "set_pinned");
	assert.equal(setPinned?.title, "Pin or unpin a note");
	assert.equal(
		tools.find((each) => each.name === "list_notes")?.title,
		"My notes, newest first",
	);
});

test("[AGENT-R002] a contract whose operation has no description or no operationId is refused, naming it", (t) => {
	const directory = home(t);
	const source = readFileSync(contract, "utf8").replace(/\r\n/g, "\n");

	const noDescription = join(directory, "no-description.yaml");
	writeFileSync(
		noDescription,
		source.replace(
			"      description: Returns one note by its id, from listNotes. Never guess an id.\n",
			"",
		),
	);
	const refused = spawnSync(generator, ["generate", noDescription], {
		encoding: "utf8",
	});
	assert.equal(refused.status, 1);
	assert.match(
		refused.stderr,
		/GET \/api\/notes\/\{id\} \(getNote\) has no description/,
	);

	const noId = join(directory, "no-id.yaml");
	writeFileSync(noId, source.replace("      operationId: setPinned\n", ""));
	const unnamed = spawnSync(generator, ["generate", noId], {
		encoding: "utf8",
	});
	assert.equal(unnamed.status, 1);
	assert.match(
		unnamed.stderr,
		/PUT \/api\/notes\/\{id\}\/pinned has no operationId/,
	);

	// The liveness probe has a description but is marked x-agent: false, and
	// an operation marked so needs none.
	const optedOut = join(directory, "opted-out.yaml");
	writeFileSync(
		optedOut,
		source.replace(
			"      description: Says whether the service is up. For monitoring, not for people or their agents.\n",
			"",
		),
	);
	assert.equal(
		spawnSync(generator, ["generate", optedOut], { encoding: "utf8" }).status,
		0,
	);
});

test("[AGENT-R009] the binary offers exactly the generator's list: names, descriptions and argument schemas", async (t) => {
	const generated = JSON.parse(
		execFileSync(generator, ["generate", contract], { encoding: "utf8" }),
	) as { id: string; description: string; input: unknown }[];
	const client = await connect(t, join(home(t), "session.json"));
	const { tools } = await client.listTools();
	assert.equal(tools.length, generated.length);
	tools.forEach((tool, index) => {
		const operation = generated[index];
		assert.equal(
			tool.name,
			operation.id.replace(/([a-z0-9])([A-Z])/g, "$1_$2").toLowerCase(),
		);
		assert.equal(tool.description, operation.description);
		assert.deepEqual(tool.inputSchema, operation.input);
	});
	// A path parameter's description, from a $ref, reaches the schema.
	const getNote = generated.find((each) => each.id === "getNote");
	assert.deepEqual(getNote?.input, {
		type: "object",
		properties: {
			id: { type: "integer", description: "The note's id, from listNotes." },
		},
		required: ["id"],
		additionalProperties: false,
	});
});
