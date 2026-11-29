import assert from "node:assert/strict";
import { test } from "node:test";
import { loadRepo } from "../../src/load.ts";
import { checkChanges } from "../../src/rules/changes.ts";
import {
	type Files,
	git,
	makeGitRoot,
	makeRoot,
	minimal,
	remove,
	requirement,
	rules,
	spec,
	write,
} from "../helpers.ts";

const base: Files = {
	...minimal,
	"core/auth/SPEC.md": spec(
		"AUTH",
		requirement("AUTH-R001"),
		requirement("AUTH-R002"),
	),
};

function changeFile(impact: string, requirements: string[] = []): string {
	return `---\nspec-impact: ${impact}\nrequirements: [${requirements.join(", ")}]\n---\nWhat changed.\n`;
}

/** Applies a change on top of the committed base and runs the rules against `main`. */
function change(files: Files, options: { commit?: boolean } = {}) {
	const root = makeGitRoot(base);
	git(root, "checkout", "-q", "-b", "work");
	write(root, files);
	if (options.commit) {
		git(root, "add", "-A");
		git(root, "commit", "-q", "-m", "change");
	}
	return checkChanges(loadRepo(root), "main");
}

test("[CHECKS-R010] a change must add exactly one valid change file", () => {
	const source = { "core/auth/src/index.ts": "export {};\n" };

	assert.deepEqual(rules(change(source).findings), ["C1"], "no change file");
	assert.deepEqual(
		change({ ...source, ".changes/a.md": changeFile("none") }).findings,
		[],
	);
	assert.deepEqual(
		change({ ...source, ".changes/a.md": changeFile("none") }, { commit: true })
			.findings,
		[],
		"committed changes count the same as uncommitted ones",
	);
	assert.deepEqual(
		rules(
			change({
				...source,
				".changes/a.md": changeFile("none"),
				".changes/b.md": changeFile("none"),
			}).findings,
		),
		["C1"],
		"two change files",
	);
	assert.deepEqual(
		rules(
			change({ ...source, ".changes/a.md": changeFile("refactor") }).findings,
		),
		["C1"],
		"unknown spec-impact",
	);
	assert.deepEqual(
		rules(
			change({ ...source, ".changes/a.md": "Just some prose.\n" }).findings,
		),
		["C1"],
		"no front matter",
	);
	assert.deepEqual(
		rules(
			change({ ...source, ".changes/a.md": changeFile("[none, adds]") })
				.findings,
		),
		["C1"],
		"none cannot be combined",
	);
});

test("[CHECKS-R010] the change check reports why it could not run instead of passing silently", () => {
	const noCommits = makeRoot(base);
	git(noCommits, "init", "-q", "-b", "main");
	assert.match(checkChanges(loadRepo(noCommits)).skipped ?? "", /no commits/);

	const unchanged = makeGitRoot(base);
	assert.match(checkChanges(loadRepo(unchanged)).skipped ?? "", /no changes/);

	const badBase = checkChanges(loadRepo(unchanged), "no-such-branch");
	assert.deepEqual(rules(badBase.findings), ["C1"]);
});

test("[CHECKS-R011] the declared spec impact must match what changed in SPEC.md", () => {
	const added = spec(
		"AUTH",
		requirement("AUTH-R001"),
		requirement("AUTH-R002"),
		requirement("AUTH-R003"),
	);
	const edited = spec(
		"AUTH",
		requirement("AUTH-R001", {}, "It now does a different thing."),
		requirement("AUTH-R002"),
	);
	const removed = spec("AUTH", requirement("AUTH-R001"));
	const run = (specText: string, file: string) =>
		rules(
			change({ "core/auth/SPEC.md": specText, ".changes/a.md": file }).findings,
		);

	assert.deepEqual(run(added, changeFile("adds", ["AUTH-R003"])), []);
	assert.deepEqual(run(edited, changeFile("updates", ["AUTH-R001"])), []);
	assert.deepEqual(run(removed, changeFile("removes", ["AUTH-R002"])), []);
	assert.deepEqual(run(edited, changeFile("editorial", ["AUTH-R001"])), []);

	assert.deepEqual(
		run(edited, changeFile("none")),
		["C2", "C2"],
		"undeclared edit",
	);
	assert.deepEqual(
		run(added, changeFile("updates", ["AUTH-R003"])),
		["C2", "C2"],
		"wrong kind",
	);
	assert.deepEqual(
		run(added, changeFile("adds", ["AUTH-R001"])),
		["C2", "C2"],
		"wrong ID",
	);
	assert.deepEqual(
		run(added, changeFile("editorial", ["AUTH-R003"])),
		["C2"],
		"editorial cannot add",
	);
	assert.deepEqual(
		rules(
			change({ ".changes/a.md": changeFile("updates", ["AUTH-R001"]) })
				.findings,
		),
		["C2", "C2"],
		"declared but nothing changed",
	);

	const both = spec(
		"AUTH",
		requirement("AUTH-R001", { Outcome: "A user can do more." }),
		requirement("AUTH-R002"),
		requirement("AUTH-R003"),
	);
	assert.deepEqual(
		run(both, changeFile("[adds, updates]", ["AUTH-R001", "AUTH-R003"])),
		[],
	);
});

test("[CHECKS-R011] deleting a module's spec counts as removing its requirements", () => {
	const root = makeGitRoot(base);
	remove(root, "core/auth");
	write(root, {
		".changes/a.md": changeFile("removes", ["AUTH-R001", "AUTH-R002"]),
	});
	assert.deepEqual(checkChanges(loadRepo(root), "main").findings, []);
});
