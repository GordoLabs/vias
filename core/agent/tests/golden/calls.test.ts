import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { before, test } from "node:test";
import {
	build,
	connect,
	environment,
	fakeApi,
	home,
	LEO,
	ROSA,
	run,
	signIn,
} from "../helpers.ts";

before(build);

test("[AGENT-R003] a tool and a command return the API's body unchanged", async (t) => {
	const api = await fakeApi(t);
	const sessionFile = join(home(t), "session.json");
	await signIn(api, sessionFile);
	const env = environment(sessionFile);

	const created = await run(
		["create-note", "--title", "Call the bank", "--color=blue"],
		env,
	);
	assert.equal(created.code, 0, created.stderr);
	assert.deepEqual(created.json, api.notes[0]);

	const client = await connect(t, sessionFile);
	const result = await client.callTool({
		name: "create_note",
		arguments: { title: "Renew passport", body: "Before June" },
	});
	assert.equal(result.isError, undefined);
	assert.deepEqual(result.structuredContent, api.notes[1]);
	const [content] = result.content as { type: string; text: string }[];
	assert.deepEqual(JSON.parse(content.text), api.notes[1]);

	// A path argument and a typed body argument: the id is a number, pinned a boolean.
	const pinned = await run(["set-pinned", "1", "--pinned", "true"], env);
	assert.equal(pinned.code, 0, pinned.stderr);
	assert.equal((pinned.json as { pinned: boolean }).pinned, true);
	const read = await client.callTool({
		name: "get_note",
		arguments: { id: 1 },
	});
	assert.equal((read.structuredContent as { pinned: boolean }).pinned, true);

	const listed = await run(["list-notes"], env);
	assert.deepEqual(listed.json, { notes: [...api.notes].reverse() });
});

test("[AGENT-R003] a refusal carries the API's code, message and field, as a tool error and a non-zero exit", async (t) => {
	const api = await fakeApi(t);
	const sessionFile = join(home(t), "session.json");
	await signIn(api, sessionFile);
	const tooLong = "x".repeat(81);

	const command = await run(
		["create-note", "--title", tooLong],
		environment(sessionFile),
	);
	assert.equal(command.code, 1);
	assert.equal(command.stdout, "");
	assert.deepEqual(command.error, {
		code: "invalid",
		message: "A title is at most 80 characters.",
		field: "title",
	});

	const client = await connect(t, sessionFile);
	const tool = await client.callTool({
		name: "create_note",
		arguments: { title: tooLong },
	});
	assert.equal(tool.isError, true);
	assert.deepEqual(tool.structuredContent, { error: command.error });

	// A value of the wrong type is the API's to refuse, not the CLI's.
	await run(["create-note", "--title", "Short"], environment(sessionFile));
	const wrongType = await run(
		["set-pinned", "1", "--pinned", "maybe"],
		environment(sessionFile),
	);
	assert.equal(wrongType.code, 1);
	assert.deepEqual(wrongType.error, {
		code: "invalid",
		message: "pinned is true or false.",
		field: "pinned",
	});

	// A missing argument and an unknown one are mistakes in the call, caught before the API is asked.
	const before = api.seen.length;
	const missing = await client.callTool({ name: "get_note", arguments: {} });
	assert.equal(missing.isError, true);
	assert.match(
		JSON.stringify(missing.structuredContent),
		/getNote needs \\"id\\"/,
	);
	const unknown = await client.callTool({
		name: "list_notes",
		arguments: { owner: "leo" },
	});
	assert.equal(unknown.isError, true);
	assert.match(JSON.stringify(unknown.structuredContent), /has no argument/);
	const usage = await run(["get-note"], environment(sessionFile));
	assert.equal(usage.code, 2);
	assert.match(usage.error?.message ?? "", /Usage: notes get-note <id>/);
	assert.equal(api.seen.length, before);

	const nowhere = await client.callTool({ name: "delete_everything" });
	assert.equal(nowhere.isError, true);
	assert.match(JSON.stringify(nowhere.structuredContent), /There is no tool/);
});

test("[AGENT-R003] an app that cannot be reached is exit code 4 and a tool error", async (t) => {
	const api = await fakeApi(t);
	const sessionFile = join(home(t), "session.json");
	await signIn(api, sessionFile);
	const client = await connect(t, sessionFile);
	// The session now points at an address where nothing listens.
	const saved = JSON.parse(readFileSync(sessionFile, "utf8"));
	writeFileSync(
		sessionFile,
		JSON.stringify({ ...saved, url: "http://127.0.0.1:1" }),
	);
	const command = await run(["list-notes"], environment(sessionFile));
	assert.equal(command.code, 4);
	assert.equal(command.error?.code, "unavailable");
	const tool = await client.callTool({ name: "list_notes", arguments: {} });
	assert.equal(tool.isError, true);
	assert.match(JSON.stringify(tool.structuredContent), /unavailable/);
});

test("[AGENT-R004] a call acts as the person who signed in, and says which surface it came through", async (t) => {
	const api = await fakeApi(t);
	const rosaFile = join(home(t), "session.json");
	const leoFile = join(home(t), "session.json");
	await signIn(api, rosaFile, ROSA);
	await signIn(api, leoFile, LEO);

	await run(["create-note", "--title", "Rosa's"], environment(rosaFile));
	const client = await connect(t, leoFile);
	await client.callTool({
		name: "create_note",
		arguments: { title: "Leo's" },
	});
	assert.deepEqual(
		api.notes.map((note) => [note.title, note.author]),
		[
			["Rosa's", ROSA.id],
			["Leo's", LEO.id],
		],
	);
	// Leo's assistant sees Leo's notes only: the API decides, as for the screen.
	const listed = await client.callTool({ name: "list_notes", arguments: {} });
	assert.deepEqual(
		(listed.structuredContent as { notes: { title: string }[] }).notes.map(
			(note) => note.title,
		),
		["Leo's"],
	);
	assert.deepEqual(
		api.seen.map((each) => [each.user, each.surface, each.client ?? null]),
		[
			[ROSA.id, "cli", null],
			[LEO.id, "mcp", "golden-test"],
			[LEO.id, "mcp", "golden-test"],
		],
	);
});

test("[AGENT-R004] with no session, or one that has ended, every tool and command is refused and changes nothing", async (t) => {
	const api = await fakeApi(t);
	const sessionFile = join(home(t), "session.json");
	const env = environment(sessionFile);

	const command = await run(["create-note", "--title", "Nobody's"], env);
	assert.equal(command.code, 3);
	assert.equal(command.error?.code, "unauthenticated");
	assert.match(command.error?.message ?? "", /run `notes login` in a terminal/);

	const client = await connect(t, sessionFile);
	const tool = await client.callTool({
		name: "create_note",
		arguments: { title: "Nobody's" },
	});
	assert.equal(tool.isError, true);
	assert.match(JSON.stringify(tool.structuredContent), /notes login/);
	assert.deepEqual(api.seen, []);

	// Signing in while the assistant is running takes effect on its next call.
	await signIn(api, sessionFile);
	const now = await client.callTool({ name: "list_notes", arguments: {} });
	assert.equal(now.isError, undefined);

	// The app ends the session: the next call is refused the same way.
	api.sessions.clear();
	const ended = await run(["create-note", "--title", "Late"], env);
	assert.equal(ended.code, 3);
	assert.match(ended.error?.message ?? "", /notes login/);
	assert.deepEqual(api.notes, []);
});
