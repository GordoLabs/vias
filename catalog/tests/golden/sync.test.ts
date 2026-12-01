import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { apply } from "../../src/apply.ts";
import { upstreamStatus } from "../../src/entries.ts";
import { type Action, plan } from "../../src/plan.ts";
import { submission } from "../../src/policy.ts";
import {
	contributed,
	entry,
	entryText,
	FORK,
	fakeExec,
	fakeGh,
	healthyFork,
	library,
	makeRoot,
	record,
} from "../fake.ts";

const problems = (actions: Action[], requirement: string) =>
	actions.filter(
		(action) => action.kind === "problem" && action.requirement === requirement,
	);

test("[CATALOG-R007] every open source project we change has one public fork", () => {
	const ok = plan([entry(contributed)], fakeGh(healthyFork()));
	assert.deepEqual(problems(ok, "CATALOG-R007"), [], "a healthy fork passes");

	const cases: [string, Record<string, unknown>][] = [
		[
			"private",
			{
				"repos/GordoLabs/better-auth": {
					...healthyFork()["repos/GordoLabs/better-auth"],
					private: true,
					visibility: "private",
				},
			},
		],
		[
			"not a fork of upstream",
			{
				"repos/GordoLabs/better-auth": {
					...healthyFork()["repos/GordoLabs/better-auth"],
					parent: undefined,
				},
			},
		],
		[
			"relicensed",
			{
				"repos/GordoLabs/better-auth": {
					...healthyFork()["repos/GordoLabs/better-auth"],
					license: { spdx_id: "FSL-1.1-ALv2" },
				},
			},
		],
		[
			"pin not in the fork",
			{
				"repos/GordoLabs/better-auth/commits/0123456789abcdef0123456789abcdef01234567":
					undefined,
			},
		],
	];
	for (const [name, change] of cases) {
		const responses: Record<string, unknown> = { ...healthyFork(), ...change };
		for (const [path, value] of Object.entries(responses))
			if (value === undefined) delete responses[path];
		const actions = plan([entry(contributed)], fakeGh(responses));
		assert.equal(problems(actions, "CATALOG-R007").length, 1, name);
	}

	const unreadable = plan(
		[entry(contributed)],
		fakeGh({
			"repos/better-auth/better-auth/releases/latest": { tag_name: "v1.7.29" },
		}),
	);
	assert.equal(problems(unreadable, "CATALOG-R007").length, 1, "unreadable");
	const [found] = problems(unreadable, "CATALOG-R007");
	assert.equal(found.kind === "problem" && found.level, "error");
});

test("[CATALOG-R009] each customization record in an open source fork states its upstream status", () => {
	assert.deepEqual(upstreamStatus("**Upstream:** candidate"), {
		state: "candidate",
	});
	assert.deepEqual(
		upstreamStatus("**Upstream:** submitted https://github.com/a/b/pull/1"),
		{ state: "submitted", url: "https://github.com/a/b/pull/1" },
	);
	assert.deepEqual(
		upstreamStatus("**Upstream:** kept Acme-specific session rules"),
		{ state: "kept", reason: "Acme-specific session rules" },
	);
	for (const bad of [
		"",
		"**Upstream:** maybe",
		"**Upstream:** submitted",
		"**Upstream:** kept",
	]) {
		assert.equal(upstreamStatus(bad), undefined, bad);
	}

	const responses = healthyFork({
		"repos/GordoLabs/better-auth/contents/.customizations": [
			{ name: "hook.md", path: ".customizations/hook.md", type: "file" },
			{ name: "rate.md", path: ".customizations/rate.md", type: "file" },
		],
		"repos/GordoLabs/better-auth/contents/.customizations/hook.md": record(
			"**Upstream:** kept GordoLabs-only",
		),
		"repos/GordoLabs/better-auth/contents/.customizations/rate.md": record(""),
	});
	const actions = plan([entry(contributed)], fakeGh(responses));
	const found = problems(actions, "CATALOG-R009");
	assert.equal(found.length, 1);
	assert.match(found[0].kind === "problem" ? found[0].message : "", /rate\.md/);
});

test("[CATALOG-R010] a new upstream release is proposed as a pin bump", () => {
	const responses = {
		"repos/better-auth/better-auth/releases/latest": { tag_name: "v1.7.29" },
	};
	const [bump] = plan([entry(library)], fakeGh(responses));
	assert.deepEqual(bump, {
		kind: "bump",
		entry: "better-auth",
		file: "catalog/entries/better-auth.md",
		from: "v1.7.28",
		to: "v1.7.29",
		package: "better-auth",
		version: "1.7.29",
	});
	assert.deepEqual(
		plan([entry({ ...library, pin: "v1.7.29" })], fakeGh(responses)),
		[],
		"nothing to do at the latest release",
	);

	const root = makeRoot({
		"catalog/entries/better-auth.md": entryText(library),
	});
	const { exec, calls } = fakeExec({
		"gh pr create": "https://github.com/GordoLabs/vias/pull/42\n",
	});
	const log = apply([bump], { root, exec, base: "main" });

	const text = readFileSync(
		join(root, "catalog/entries/better-auth.md"),
		"utf8",
	);
	assert.match(text, /^pin: v1\.7\.29$/m);
	assert.doesNotMatch(text, /v1\.7\.28/);
	assert.ok(calls.includes("pnpm -r update better-auth@1.7.29"));
	assert.ok(
		calls.some((call) =>
			call.startsWith(
				"git checkout --quiet -B catalog-sync/better-auth-v1.7.29 origin/main",
			),
		),
	);
	const create = calls.find((call) => call.startsWith("gh pr create"));
	assert.ok(create?.includes("--base main"));
	assert.match(create ?? "", /automated job/);
	assert.ok(calls.some((call) => call.includes("new-change.ts")));
	assert.deepEqual(log, [
		"opened  better-auth: https://github.com/GordoLabs/vias/pull/42",
	]);

	const again = fakeExec({
		"gh pr list": "https://github.com/GordoLabs/vias/pull/42\n",
	});
	apply([bump], { root, exec: again.exec, base: "main" });
	assert.ok(
		!again.calls.some((call) => call.startsWith("gh pr create")),
		"an open bump is not opened twice",
	);
});

test("[CATALOG-R013] a contribution is offered only within the project's contribution policy", () => {
	const of = (fields: Record<string, string>) =>
		submission(entry({ ...contributed, ...fields })).by;

	assert.equal(of({}), "sync");
	assert.equal(of({ automated: "disclosed" }), "sync");
	assert.equal(of({ contributing: "" }), "nobody");
	assert.equal(of({ agreement: "" }), "nobody");
	assert.equal(of({ automated: "unknown" }), "nobody");
	assert.equal(of({ automated: "" }), "nobody");
	assert.equal(of({ automated: "forbidden" }), "nobody");
	assert.equal(of({ agreement: "cla" }), "nobody");
	assert.equal(of({ agreement: "cla", "cla-signed": "yes" }), "sync");
	assert.equal(of({ agreement: "dco" }), "person");
	assert.equal(of({ agreement: "dco", "bot-sign-off": "yes" }), "sync");

	const responses = healthyFork({
		"repos/GordoLabs/better-auth/contents/.customizations": [
			{ name: "hook.md", path: ".customizations/hook.md", type: "file" },
		],
		"repos/GordoLabs/better-auth/contents/.customizations/hook.md": record(
			"**Upstream:** candidate",
		),
	});
	const forbidden = plan(
		[entry({ ...contributed, automated: "forbidden" })],
		fakeGh(responses),
	).find((action) => action.kind === "package");
	assert.ok(forbidden?.kind === "package");
	assert.equal(
		forbidden.submission.by,
		"nobody",
		"a candidate in a project that forbids automation is never submitted",
	);
	assert.equal(FORK, "https://github.com/GordoLabs/better-auth");
});
