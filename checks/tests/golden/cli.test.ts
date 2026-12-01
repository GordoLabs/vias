import assert from "node:assert/strict";
import { resolve } from "node:path";
import { test } from "node:test";
import {
	junit,
	makeRoot,
	minimal,
	requirement,
	spec,
	testcase,
} from "../helpers.ts";
import { run as vias } from "../vias.ts";

/** `vias check <argv>`, from `cwd`: what a person types. */
function run(argv: string[], cwd: string) {
	return vias(["check", ...argv], cwd);
}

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
	run(["spec"], repoRoot); // builds the binary first, so the budget measures only the checks
	const started = performance.now();
	const result = run(["spec", "boundaries"], repoRoot);
	const elapsed = performance.now() - started;
	assert.notEqual(result.code, 2, result.stdout);
	assert.ok(
		elapsed < 5000,
		`took ${Math.round(elapsed)} ms, budget is 5000 ms`,
	);
});

test("[CHECKS-R015] the default root is an app's root, or the top of the git repository the checks run in", () => {
	const passing = makeRoot({ ...minimal, "docs/README.md": "# Docs\n" });
	const inside = resolve(passing, "docs");
	// Not a git repository: the current directory is the root, and it has no modules.
	const outside = JSON.parse(run(["spec", "--format", "json"], inside).stdout);
	assert.deepEqual(outside.findings, []);

	const app = makeRoot({
		"SPEC.md": spec("TRACK", requirement("TRACK-R001", { Persona: "NOBODY" })),
	});
	const fromApp = JSON.parse(run(["spec", "--format", "json"], app).stdout);
	assert.deepEqual(
		fromApp.findings.map((finding: { rule: string }) => finding.rule),
		["U2"],
		"a directory with a SPEC.md is an app's root",
	);

	const fromBelow = JSON.parse(
		run(["spec", "--format", "json"], resolve(repoRoot, "checks/src")).stdout,
	);
	assert.equal(
		fromBelow.ok,
		true,
		"in this repository, the checks run on its top directory",
	);
	assert.ok(run(["--help"], repoRoot).stdout.includes("check"));
	assert.match(vias(["version"]).stdout, /^vias \d+\.\d+\.\d+/);
	assert.equal(vias([]).code, 2);
});
