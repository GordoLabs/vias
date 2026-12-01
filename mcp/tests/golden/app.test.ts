import assert from "node:assert/strict";
import { test } from "node:test";
import { ask, connect, makeApp } from "../helpers.ts";

test("[MCP-R006] in an app's repository the app and its pinned platform are both answered for", async (t) => {
	const client = await connect(t, makeApp());

	const { layout, modules } = await ask(client, "list_modules");
	assert.equal(layout, "app");
	assert.deepEqual(
		modules.map((module: { dir: string; tier: string; source: string }) => [
			module.dir,
			module.tier,
			module.source,
		]),
		[
			[".", "app", "repository"],
			[".platform/core/auth", "core", "platform"],
			[".platform/packs/ops", "pack", "platform"],
			[".platform/checks", "tool", "platform"],
		],
	);

	const own = await ask(client, "get_spec", { module: "tracker" });
	assert.equal(own.prefix, "TRACK");
	assert.equal(own.requirements[0].id, "TRACK-R001");
	assert.equal(own.requirements[0].file, "SPEC.md");
	assert.deepEqual(await ask(client, "get_spec", { module: "." }), own);

	const core = await ask(client, "get_requirement", { id: "AUTH-R001" });
	assert.equal(core.module, "auth");
	assert.equal(core.file, ".platform/core/auth/SPEC.md");

	const { decisions } = await ask(client, "list_decisions");
	assert.deepEqual(
		decisions.map((record: { id: string; source: string }) => [
			record.id,
			record.source,
		]),
		[
			["ADR-0001", "platform"],
			["ADR-0004", "repository"],
		],
	);
	const pinned = await ask(client, "get_decision", { id: "ADR-0001" });
	assert.equal(pinned.file, ".platform/docs/adr/0001-sessions-are-cookies.md");
	assert.match(pinned.text, /Decision of ADR-0001\./);

	const { personas } = await ask(client, "list_personas");
	assert.deepEqual(
		personas.map((persona: { id: string; tier: string }) => [
			persona.id,
			persona.tier,
		]),
		[
			["BUILDER", "core"],
			["USER", "core"],
			["TRIAGER", "app"],
		],
	);

	// `skills/` is a link into the pinned platform.
	const { skills } = await ask(client, "list_skills");
	assert.deepEqual(
		skills.map((skill: { name: string }) => skill.name),
		["add-field", "orient"],
	);
	const orient = await ask(client, "get_skill", { name: "orient" });
	assert.match(orient.text, /Step one of orient\./);

	const report = await ask(client, "run_checks");
	assert.deepEqual(report.ran, ["spec", "boundaries"]);
	assert.equal(report.passed, true, JSON.stringify(report.findings));
});
