import assert from "node:assert/strict";
import { test } from "node:test";
import { loadRepo } from "../../src/load.ts";
import { checkDrift } from "../../src/rules/drift.ts";
import {
	type Files,
	git,
	makeGitRoot,
	minimal,
	remove,
	rules,
	write,
} from "../helpers.ts";

const upstream: Files = {
	...minimal,
	"src/app.ts": "export const app = 1;\n",
	"src/internal/query.ts": "export const query = 1;\n",
	"web/Card.tsx": "export const Card = 1;\n",
	"pnpm-lock.yaml": "lockfileVersion: 9\n",
};

function record(
	files: string,
	body = "**Why:** Acme bills by the hour.\n**Reapply:** Keep the hourly rate column.\n",
): string {
	return `---\nfiles: [${files}]\nrequirements: [ACME-R001]\n---\n\n${body}`;
}

/** A fork: upstream's files committed and marked as `upstream/main`, then the fork's own changes on top. */
function fork(changes: Files, removed: string[] = []) {
	const root = makeGitRoot(upstream);
	git(root, "branch", "upstream/main");
	write(root, { ".customizations/README.md": "Records.\n", ...changes });
	for (const path of removed) remove(root, path);
	return checkDrift(loadRepo(root));
}

test("[CHECKS-R019] an edit to an upstream file needs a record", () => {
	assert.deepEqual(fork({}), { findings: [] });
	assert.deepEqual(
		fork({ "org/theme.ts": "export const theme = 1;\n" }),
		{ findings: [] },
		"a new file is the fork's own and needs no record",
	);
	assert.deepEqual(
		fork({ "pnpm-lock.yaml": "lockfileVersion: 9\nextra: 1\n" }),
		{ findings: [] },
		"a lockfile is regenerated, not merged",
	);

	const unrecorded = fork({ "src/app.ts": "export const app = 2;\n" });
	assert.deepEqual(rules(unrecorded.findings), ["D1"]);
	assert.equal(unrecorded.findings[0].file, "src/app.ts");
	assert.deepEqual(rules(fork({}, ["web/Card.tsx"]).findings), ["D1"]);

	assert.deepEqual(
		fork({
			"src/app.ts": "export const app = 2;\n",
			".customizations/hourly-rate.md": record("src/app.ts"),
		}),
		{ findings: [] },
	);
	assert.deepEqual(
		fork(
			{
				"web/Card.tsx": "export const Card = 2;\n",
				".customizations/own-web.md": record("web/"),
			},
			[],
		),
		{ findings: [] },
		"an entry ending in / covers the directory",
	);

	const notAFork = makeGitRoot(upstream);
	git(notAFork, "branch", "upstream/main");
	write(notAFork, { "src/app.ts": "export const app = 2;\n" });
	assert.deepEqual(
		checkDrift(loadRepo(notAFork)),
		{ findings: [] },
		"without .customizations/ the repository is not a fork",
	);
	assert.deepEqual(
		rules(checkDrift(loadRepo(notAFork), "upstream/main").findings),
		["D1"],
	);

	const noRemote = makeGitRoot(upstream);
	write(noRemote, { ".customizations/README.md": "Records.\n" });
	const skipped = checkDrift(loadRepo(noRemote));
	assert.deepEqual(skipped.findings, []);
	assert.match(skipped.skipped ?? "", /no upstream ref/);
});

test("[CHECKS-R020] an edit to the app's internal code is called out", () => {
	const result = fork({
		"src/internal/query.ts": "export const query = 2;\n",
		".customizations/faster-query.md": record("src/internal/query.ts"),
	});
	assert.deepEqual(rules(result.findings), ["D2"]);
	assert.equal(result.findings[0].level, "warning");
	assert.equal(result.findings[0].file, "src/internal/query.ts");

	assert.deepEqual(
		rules(
			fork({ "src/internal/query.ts": "export const query = 2;\n" }).findings,
		),
		["D1", "D2"],
	);
	assert.deepEqual(
		fork({ "org/internal/own.ts": "export const own = 1;\n" }),
		{ findings: [] },
		"the fork's own internal code is not upstream's",
	);
});

test("[CHECKS-R021] a customization record is well formed and still true", () => {
	const edit = { "src/app.ts": "export const app = 2;\n" };
	const bad = (content: string) =>
		rules(fork({ ...edit, ".customizations/x.md": content }).findings);

	assert.deepEqual(bad("no front matter\n"), ["D1", "D3"]);
	assert.deepEqual(bad(record("")), ["D1", "D3"]);
	assert.deepEqual(bad(record("src/app.ts", "**Reapply:** Redo it.\n")), [
		"D3",
	]);
	assert.deepEqual(bad(record("src/app.ts", "**Why:** Because.\n")), ["D3"]);

	const stale = fork({
		...edit,
		".customizations/x.md": record("src/app.ts, web/Card.tsx"),
	});
	assert.deepEqual(rules(stale.findings), ["D3"]);
	assert.equal(stale.findings[0].file, ".customizations/x.md");
	assert.match(stale.findings[0].message, /web\/Card\.tsx/);
});
