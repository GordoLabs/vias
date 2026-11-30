import assert from "node:assert/strict";
import { test } from "node:test";
import { checkCatalog } from "../../src/rules/catalog.ts";
import { type Files, makeRepo, minimal, rules } from "../helpers.ts";

const ADRS: Files = {
	"docs/adr/0006-a-decision.md": "# ADR-0006: A decision\n",
	"docs/adr/0009-another-decision.md": "# ADR-0009: Another decision\n",
};

function entry(
	fields: Record<string, string>,
	body = "Used by core/auth.",
): string {
	const lines = Object.entries(fields)
		.filter(([, value]) => value !== "")
		.map(([key, value]) => `${key}: ${value}`);
	return `---\n${lines.join("\n")}\n---\n\n${body}\n`;
}

const library: Record<string, string> = {
	id: "better-auth",
	kind: "library",
	origin: "open-source",
	repository: "https://github.com/better-auth/better-auth",
	pin: "v1.7.29",
	license: "MIT",
	access: "public",
	relationship: "use",
	why: "ADR-0006",
};

const app: Record<string, string> = {
	id: "issue-tracker",
	kind: "app",
	origin: "ours",
	repository: "https://github.com/GordoLabs/issue-tracker",
	pin: "b53fd940c10acb1b6aa8ce7f3e69fca44573d583",
	license: "FSL-1.1-ALv2",
	access: "granted",
};

function check(...entries: Record<string, string>[]): string[] {
	const files: Files = { ...minimal, ...ADRS };
	for (const fields of entries) {
		files[`catalog/entries/${fields.file ?? fields.id}.md`] = entry({
			...fields,
			file: "",
		});
	}
	return rules(checkCatalog(makeRepo(files)));
}

test("[CATALOG-R002] a malformed catalog entry is rejected", () => {
	assert.deepEqual(check(library, app), [], "well-formed entries pass");
	assert.deepEqual(
		rules(checkCatalog(makeRepo(minimal))),
		[],
		"no catalog, nothing to check",
	);

	for (const key of [
		"id",
		"kind",
		"origin",
		"repository",
		"pin",
		"license",
		"access",
	]) {
		const missing = check({ ...app, [key]: "", file: "issue-tracker" });
		assert.ok(missing.includes("E1"), `missing ${key}`);
	}

	assert.deepEqual(check({ ...library, kind: "framework" }), ["E1"]);
	assert.deepEqual(check({ ...library, automated: "maybe" }), ["E1"]);
	assert.deepEqual(check({ ...library, relationship: "" }), ["E1"]);
	assert.deepEqual(check({ ...app, relationship: "use" }), ["E1"]);
	assert.deepEqual(check({ ...library, relationship: "contribute" }), ["E1"]);
	assert.deepEqual(
		check({
			...library,
			relationship: "contribute",
			fork: "https://github.com/GordoLabs/better-auth",
		}),
		[],
	);
	assert.deepEqual(check({ ...library, id: "auth", file: "better-auth" }), [
		"E1",
	]);
	assert.deepEqual(check({ ...library, why: "ADR-0042" }), ["E1"]);
	assert.deepEqual(check({ ...library, why: "because" }), ["E1"]);
	assert.deepEqual(check({ ...library, why: "[ADR-0006, ADR-0009]" }), []);

	const noFrontmatter = makeRepo({
		...minimal,
		"catalog/entries/broken.md": "# Not an entry\n",
	});
	assert.deepEqual(rules(checkCatalog(noFrontmatter)), ["E1"]);

	const duplicate = makeRepo({
		...minimal,
		...ADRS,
		"catalog/entries/better-auth.md": entry(library),
		"catalog/entries/better-auth-copy.md": entry({
			...library,
			id: "better-auth",
		}),
	});
	assert.deepEqual(
		rules(checkCatalog(duplicate)),
		["E1", "E1"],
		"a file name mismatch and a reused id",
	);

	const finding = checkCatalog(
		makeRepo({
			...minimal,
			"catalog/entries/x.md": entry({ ...app, id: "x", kind: "thing" }),
		}),
	)[0];
	assert.equal(finding.requirement, "CATALOG-R002");
	assert.equal(finding.file, "catalog/entries/x.md");
});

test("[CATALOG-R003] a catalog entry is pinned to a tag or a commit, never a branch", () => {
	for (const pin of [
		"v1.7.29",
		"better-auth@1.7.29",
		"REL_16_4",
		"0.4.0",
		"b53fd940c10acb1b6aa8ce7f3e69fca44573d583",
	]) {
		assert.deepEqual(check({ ...library, pin }), [], pin);
	}
	for (const pin of ["main", "master", "next", "HEAD", "b53fd94"]) {
		assert.deepEqual(check({ ...library, pin }), ["E2"], pin);
	}
});

test("[CATALOG-R004] a catalog entry states who may read it", () => {
	assert.deepEqual(check({ ...app, access: "public" }), []);
	assert.deepEqual(check({ ...app, access: "granted" }), []);
	assert.deepEqual(check({ ...app, access: "acme-only" }), ["E3"]);
});

test("[CATALOG-R005] a license outside the allow-list needs a decision record", () => {
	for (const license of ["Apache-2.0", "BSD-3-Clause", "PostgreSQL"]) {
		assert.deepEqual(check({ ...library, license, why: "" }), [], license);
	}
	assert.deepEqual(check({ ...library, license: "GPL-3.0-only", why: "" }), [
		"E4",
	]);
	assert.deepEqual(
		check({ ...library, license: "GPL-3.0-only", why: "ADR-0009" }),
		[],
	);
});

test("[CATALOG-R006] a lasting fork names the decision that explains it", () => {
	const fork = {
		...library,
		relationship: "fork",
		fork: "https://github.com/GordoLabs/better-auth",
	};
	assert.deepEqual(check(fork), []);
	assert.deepEqual(check({ ...fork, why: "" }), ["E5"]);
});
