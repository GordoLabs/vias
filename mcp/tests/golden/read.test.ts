import assert from "node:assert/strict";
import { test } from "node:test";
import { ask, connect, makePlatform, refusal } from "../helpers.ts";

test("[MCP-R001] modules, a module's spec and a single requirement come back as data", async (t) => {
	const client = await connect(t, makePlatform());

	const { layout, modules } = await ask(client, "list_modules");
	assert.equal(layout, "platform");
	assert.deepEqual(
		modules.map((module: { dir: string }) => module.dir),
		["core/auth", "packs/ops"],
	);
	assert.deepEqual(modules[0], {
		name: "auth",
		tier: "core",
		dir: "core/auth",
		source: "repository",
		spec_file: "core/auth/SPEC.md",
		has_spec: true,
		requirements: { active: 1, proposed: 1, total: 2 },
	});
	assert.equal(modules[1].tier, "pack");

	const auth = await ask(client, "get_spec", { module: "auth" });
	assert.equal(auth.prefix, "AUTH");
	assert.equal(auth.module.dir, "core/auth");
	assert.deepEqual(auth.requirements[0], {
		id: "AUTH-R001",
		module: "auth",
		title: "Title of AUTH-R001",
		personas: ["USER", "BUILDER"],
		outcome: "A user can do the thing.",
		kind: "behavior",
		status: "active",
		budget: null,
		why: ["ADR-0001"],
		statement: "A request with a live session resolves to its user.",
		file: "core/auth/SPEC.md",
		line: 8,
	});
	assert.equal(auth.requirements[1].kind, "performance");
	assert.equal(auth.requirements[1].status, "proposed");
	assert.equal(
		auth.requirements[1].budget,
		"p95 response under 300 ms, 50 concurrent users",
	);
	// A module can be named by its directory as well as its name.
	assert.deepEqual(
		await ask(client, "get_spec", { module: "core/auth" }),
		auth,
	);

	const one = await ask(client, "get_requirement", { id: "AUTH-R001" });
	assert.deepEqual(one, auth.requirements[0]);
});

test("[MCP-R002] decision records are listed and read by ID", async (t) => {
	const client = await connect(t, makePlatform());

	const { decisions } = await ask(client, "list_decisions");
	assert.deepEqual(decisions, [
		{
			id: "ADR-0001",
			title: "Sessions are cookies",
			status: "accepted (2026-11-30)",
			source: "repository",
			file: "docs/adr/0001-sessions-are-cookies.md",
		},
	]);

	const record = await ask(client, "get_decision", { id: "ADR-0001" });
	assert.equal(record.title, "Sessions are cookies");
	assert.match(record.text, /^# ADR-0001: Sessions are cookies/);
	assert.match(record.text, /Decision of ADR-0001\./);
});

test("[MCP-R003] personas are listed with who they are and what they want", async (t) => {
	const client = await connect(t, makePlatform());

	const { personas } = await ask(client, "list_personas");
	assert.deepEqual(
		personas.find((persona: { id: string }) => persona.id === "BUILDER"),
		{
			id: "BUILDER",
			name: "Builder",
			tier: "core",
			owner: null,
			confidence: "observed",
			who: "A person building an app.",
			wants: "To ship without rebuilding sign-in.",
			file: "personas/BUILDER.md",
		},
	);
	assert.deepEqual(
		personas.map((persona: { id: string }) => persona.id).sort(),
		["BUILDER", "USER"],
	);
});

test("[MCP-R004] skills are listed from their front matter and read in full", async (t) => {
	const client = await connect(t, makePlatform());

	const { skills } = await ask(client, "list_skills");
	assert.deepEqual(skills, [
		{
			name: "add-field",
			description: "Does add-field. Use when add-field is needed.",
			tiers: ["app"],
			file: "skills/add-field/SKILL.md",
		},
		{
			name: "orient",
			description: "Does orient. Use when orient is needed.",
			tiers: ["core", "pack", "app", "tool"],
			file: "skills/orient/SKILL.md",
		},
	]);

	const orient = await ask(client, "get_skill", { name: "orient" });
	assert.equal(orient.name, "orient");
	assert.deepEqual(orient.tiers, ["core", "pack", "app", "tool"]);
	assert.match(orient.text, /^---\nname: orient\n/);
	assert.match(orient.text, /Step one of orient\./);
});

test("[MCP-R007] an unknown name is refused with what was not found and the tool that lists valid values", async (t) => {
	const client = await connect(t, makePlatform());

	const module = await refusal(client, "get_spec", { module: "billing" });
	assert.match(module, /`billing`/);
	assert.match(module, /list_modules/);

	const requirement = await refusal(client, "get_requirement", {
		id: "AUTH-R999",
	});
	assert.match(requirement, /`AUTH-R999`/);
	assert.match(requirement, /get_spec/);

	const record = await refusal(client, "get_decision", { id: "ADR-0042" });
	assert.match(record, /`ADR-0042`/);
	assert.match(record, /list_decisions/);

	const skill = await refusal(client, "get_skill", { name: "add-magic" });
	assert.match(skill, /`add-magic`/);
	assert.match(skill, /list_skills/);

	// A missing or misnamed argument is refused the same way, not answered with a guess.
	assert.match(await refusal(client, "get_spec"), /`module`/);
	assert.match(
		await refusal(client, "get_spec", { module: "auth", path: "/etc" }),
		/does not take `path`/,
	);
});
