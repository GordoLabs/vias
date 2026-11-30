// Untagged: behavior whose requirements stay proposed until the agent jobs exist (CATALOG-R011, R014).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { apply, setFields } from "../src/apply.ts";
import { slug, versionOf } from "../src/entries.ts";
import { plan } from "../src/plan.ts";
import {
	contributed,
	entry,
	entryText,
	fakeExec,
	fakeGh,
	healthyFork,
	makeRoot,
	record,
} from "./fake.ts";

test("a fork that lacks upstream's latest release is planned for a merge", () => {
	const behind = healthyFork({
		"repos/better-auth/better-auth/compare/v1.7.29...GordoLabs:main": {
			status: "diverged",
		},
	});
	const kinds = plan([entry(contributed)], fakeGh(behind)).map((a) => a.kind);
	assert.ok(kinds.includes("merge-upstream"));
	const current = plan([entry(contributed)], fakeGh(healthyFork())).map(
		(a) => a.kind,
	);
	assert.ok(!current.includes("merge-upstream"));
});

test("a submitted change in upstream's release is planned for retirement", () => {
	const responses: Record<string, unknown> = healthyFork({
		"repos/GordoLabs/better-auth/contents/.customizations": [
			{ name: "hook.md", path: ".customizations/hook.md", type: "file" },
		],
		"repos/GordoLabs/better-auth/contents/.customizations/hook.md": record(
			"**Upstream:** submitted https://github.com/better-auth/better-auth/pull/7",
		),
		"repos/better-auth/better-auth/pulls/7": {
			html_url: "https://github.com/better-auth/better-auth/pull/7",
			state: "closed",
			merged_at: "2026-11-01T00:00:00Z",
			merge_commit_sha: "abc",
		},
		"repos/better-auth/better-auth/compare/abc...v1.7.29": {
			status: "ahead",
		},
	});
	const retire = plan([entry(contributed)], fakeGh(responses)).find(
		(action) => action.kind === "retire",
	);
	assert.ok(retire);

	responses["repos/better-auth/better-auth/compare/abc...v1.7.29"] = {
		status: "behind",
	};
	assert.ok(
		!plan([entry(contributed)], fakeGh(responses)).some(
			(action) => action.kind === "retire",
		),
		"merged after the release: not yet",
	);
});

test("a contribute fork with no records goes back to use", () => {
	const actions = plan([entry(contributed)], fakeGh(healthyFork()));
	const back = actions.find((action) => action.kind === "return-to-use");
	assert.ok(back);

	const root = makeRoot({
		"catalog/entries/better-auth.md": entryText(contributed),
	});
	const { exec } = fakeExec();
	apply(actions, { root, exec, base: "main" });
	const text = readFileSync(
		join(root, "catalog/entries/better-auth.md"),
		"utf8",
	);
	assert.match(text, /^relationship: use$/m);
	assert.match(text, /^pin: v1\.7\.29$/m);
	assert.doesNotMatch(text, /^fork:/m);
});

test("helpers", () => {
	assert.equal(
		slug("https://github.com/better-auth/better-auth"),
		"better-auth/better-auth",
	);
	assert.equal(slug("https://github.com/GordoLabs/vias.git"), "GordoLabs/vias");
	assert.equal(slug("https://gitlab.com/a/b"), undefined);
	assert.equal(versionOf("v1.7.29"), "1.7.29");
	assert.equal(versionOf("better-auth@1.7.29"), "1.7.29");
	assert.equal(versionOf("main"), undefined);
	assert.equal(
		setFields("---\nid: x\npin: a\nfork: f\n---\n\nbody: keep\n", {
			pin: "b",
			fork: undefined,
		}),
		"---\nid: x\npin: b\n---\n\nbody: keep\n",
	);
});
