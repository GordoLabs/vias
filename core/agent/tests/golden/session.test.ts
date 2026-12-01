import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { before, test } from "node:test";
import {
	build,
	environment,
	fakeApi,
	home,
	PASSWORD,
	ROSA,
	run,
} from "../helpers.ts";

before(build);

test("[AGENT-R005] signing in takes the password from the environment, keeps the session in a file only the user can read, and never keeps the password", async (t) => {
	const api = await fakeApi(t);
	const sessionFile = join(home(t), "config", "notes", "session.json");

	const login = await run(
		["login", "--url", `${api.url}/some/page`, "--email", ROSA.email],
		environment(sessionFile, { NOTES_PASSWORD: PASSWORD }),
	);
	assert.equal(login.code, 0, login.stderr);
	assert.deepEqual(login.json, { signed_in: ROSA, url: api.url });

	const saved = readFileSync(sessionFile, "utf8");
	assert.ok(!saved.includes(PASSWORD));
	const session = JSON.parse(saved);
	assert.equal(session.url, api.url);
	// Both cookies, without their attributes.
	assert.match(session.cookie, /^session=[^;]+; session_data=cached$/);
	if (process.platform !== "win32") {
		assert.equal(statSync(sessionFile).mode & 0o777, 0o600);
	}

	const whoami = await run(["whoami"], environment(sessionFile));
	assert.deepEqual(whoami.json, { user: ROSA, url: api.url });
});

test("[AGENT-R005] the password is never an argument, and signing in is refused when there is nobody to ask", async (t) => {
	const api = await fakeApi(t);
	const sessionFile = join(home(t), "session.json");

	const asArgument = await run(
		["login", "--url", api.url, "--email", ROSA.email, "--password", PASSWORD],
		environment(sessionFile),
	);
	assert.equal(asArgument.code, 2);
	assert.match(asArgument.error?.message ?? "", /no option --password/);

	// stdin is a pipe, as it is when an agent runs the command.
	const noTerminal = await run(
		["login", "--url", api.url, "--email", ROSA.email],
		environment(sessionFile),
		`${PASSWORD}\n`,
	);
	assert.equal(noTerminal.code, 2);
	assert.match(
		noTerminal.error?.message ?? "",
		/asks for the password in a terminal/,
	);
	assert.equal(api.sessions.size, 0);

	const wrong = await run(
		["login", "--url", api.url, "--email", ROSA.email],
		environment(sessionFile, { NOTES_PASSWORD: "wrong" }),
	);
	assert.equal(wrong.code, 3);
	assert.equal(wrong.error?.message, "The email or the password is wrong.");
	assert.ok(!existsSync(sessionFile));
});

test("[AGENT-R005] signing out ends the session at the app and removes the file", async (t) => {
	const api = await fakeApi(t);
	const sessionFile = join(home(t), "session.json");
	await run(
		["login", "--url", api.url, "--email", ROSA.email],
		environment(sessionFile, { NOTES_PASSWORD: PASSWORD }),
	);
	assert.equal(api.sessions.size, 1);

	const logout = await run(["logout"], environment(sessionFile));
	assert.equal(logout.code, 0);
	assert.deepEqual(logout.json, { signed_out: true });
	assert.equal(api.sessions.size, 0);
	assert.ok(!existsSync(sessionFile));

	const whoami = await run(["whoami"], environment(sessionFile));
	assert.equal(whoami.code, 3);
});

test("[AGENT-R010] the app's user skills ship inside its CLI and install into an assistant's skills folder", async (t) => {
	const sessionFile = join(home(t), "session.json");
	const listed = await run(["skills"], environment(sessionFile));
	assert.equal(listed.code, 0);
	const skills = (
		listed.json as { skills: { name: string; description: string }[] }
	).skills;
	assert.deepEqual(
		skills.map((each) => each.name),
		["take-notes"],
	);
	assert.match(skills[0].description, /^Write down and find/);

	const target = join(home(t), "skills");
	const installed = await run(
		["skills", "--install", target],
		environment(sessionFile),
	);
	assert.equal(installed.code, 0, installed.stderr);
	assert.deepEqual(readdirSync(target), ["take-notes"]);
	const skill = readFileSync(join(target, "take-notes", "SKILL.md"), "utf8");
	assert.match(skill, /^---\nname: take-notes\n/);
	// The skill names tools the binary offers.
	assert.match(skill, /`create_note`/);
});
