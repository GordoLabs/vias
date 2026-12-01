import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { test } from "node:test";
import { run } from "../../src/cli.ts";
import {
	junit,
	makeRoot,
	minimal,
	requirement,
	spec,
	testcase,
} from "../helpers.ts";

const repoRoot = resolve(import.meta.dirname, "../../..");

test("[CHECKS-R015] results are machine-readable and the exit code says pass or fail", () => {
	const passing = makeRoot({
		...minimal,
		".reports/junit/unit.xml": junit(testcase("[AUTH-R001] signs a user in")),
	});
	const ok = run(["all", "--format", "json"], passing);
	assert.equal(ok.code, 0);
	const report = JSON.parse(ok.stdout);
	assert.equal(report.ok, true);
	assert.deepEqual(report.ran, [
		"spec",
		"boundaries",
		"proof",
		"changes",
		"drift",
		"catalog",
	]);
	assert.equal(
		report.skipped[0].command,
		"changes",
		"a rule that could not run is reported, not hidden",
	);

	const failing = makeRoot({
		...minimal,
		"core/auth/SPEC.md": spec(
			"AUTH",
			requirement("AUTH-R001", { Outcome: "" }),
		),
	});
	const bad = run(["spec", "--root", failing, "--format", "json"], passing);
	assert.equal(bad.code, 1);
	const [finding] = JSON.parse(bad.stdout).findings;
	assert.deepEqual(
		{
			rule: finding.rule,
			level: finding.level,
			file: finding.file,
			requirement: finding.requirement,
		},
		{
			rule: "S1",
			level: "error",
			file: "core/auth/SPEC.md",
			requirement: "AUTH-R001",
		},
	);
	assert.match(
		run(["spec"], failing).stdout,
		/^error {2}S1 {2}core\/auth\/SPEC\.md:\d+ {2}AUTH-R001 /,
	);

	assert.equal(run([], passing).code, 2);
	assert.equal(run(["nonsense"], passing).code, 2);
});

test("[CHECKS-R016] the static checks finish within their budget on this repository", () => {
	const started = performance.now();
	const result = spawnSync(
		process.execPath,
		["checks/src/cli.ts", "spec", "boundaries"],
		{
			cwd: repoRoot,
			encoding: "utf8",
		},
	);
	const elapsed = performance.now() - started;
	assert.notEqual(result.status, 2, result.stdout);
	assert.ok(
		elapsed < 5000,
		`took ${Math.round(elapsed)} ms, budget is 5000 ms`,
	);
});
