import assert from "node:assert/strict";
import { symlinkSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { makeRoot } from "../../../checks/tests/helpers.ts";
import {
	ask,
	connect,
	decision,
	makePlatform,
	refusal,
	skill,
} from "../helpers.ts";

test("[MCP-R008] no tool input reads a file outside the repository", async (t) => {
	const outside = makeRoot({
		"leak/SKILL.md": skill("leak", "app").replace("Step one", "TOP-SECRET"),
		"0009-leak.md": decision("ADR-0009", "TOP-SECRET"),
		"0001-sessions-are-cookies.md": decision("ADR-0001", "TOP-SECRET"),
	});
	const root = makePlatform();
	// Links that lead out of the repository are not followed.
	symlinkSync(join(outside, "leak"), join(root, "skills/leak"), "dir");
	symlinkSync(
		join(outside, "0009-leak.md"),
		join(root, "docs/adr/0009-leak.md"),
	);
	const client = await connect(t, root);

	const { skills } = await ask(client, "list_skills");
	assert.deepEqual(
		skills.map((entry: { name: string }) => entry.name),
		["add-field", "orient"],
	);
	const { decisions } = await ask(client, "list_decisions");
	assert.deepEqual(
		decisions.map((entry: { id: string }) => entry.id),
		["ADR-0001"],
	);

	const outsideName = outside.split("/").pop();
	const attempts: [string, Record<string, unknown>][] = [
		["get_skill", { name: "leak" }],
		["get_skill", { name: `../../${outsideName}/leak` }],
		["get_skill", { name: join(outside, "leak") }],
		["get_skill", { name: "orient/../../docs" }],
		["get_skill", { name: ".." }],
		["get_decision", { id: "ADR-0009" }],
		["get_decision", { id: `../../../${outsideName}/0001` }],
		["get_decision", { id: `ADR-0001/../../../${outsideName}/0001` }],
		["get_decision", { id: join(outside, "0009-leak.md") }],
		["get_spec", { module: `../${outsideName}` }],
		["get_spec", { module: outside }],
		["get_requirement", { id: "../../etc/passwd" }],
	];
	for (const [name, args] of attempts) {
		const message = await refusal(client, name, args);
		assert.doesNotMatch(
			message,
			/TOP-SECRET/,
			`${name} ${JSON.stringify(args)}`,
		);
	}
});
