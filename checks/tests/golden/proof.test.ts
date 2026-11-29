import assert from "node:assert/strict";
import { test } from "node:test";
import { checkProof } from "../../src/rules/proof.ts";
import {
	junit,
	makeRepo,
	minimal,
	requirement,
	rules,
	spec,
	testcase,
} from "../helpers.ts";

const REPORTS = ".reports/junit";
const withReport = (xml: string, files = minimal) =>
	makeRepo({ ...files, [`${REPORTS}/unit.xml`]: xml });

test("[CHECKS-R007] an active requirement needs a tagged test that ran and passed", () => {
	const passing = withReport(junit(testcase("[AUTH-R001] signs a user in")));
	assert.deepEqual(checkProof(passing, REPORTS), []);

	const untagged = withReport(junit(testcase("signs a user in")));
	assert.deepEqual(rules(checkProof(untagged, REPORTS)), ["P1"]);

	const skipped = withReport(
		junit(
			testcase("[AUTH-R001] signs a user in", {
				body: '<skipped type="skipped"/>',
			}),
		),
	);
	assert.deepEqual(rules(checkProof(skipped, REPORTS)), ["P1"]);

	const failed = withReport(
		junit(
			testcase("[AUTH-R001] signs a user in", {
				body: '<failure message="no"/>',
			}),
		),
	);
	assert.deepEqual(rules(checkProof(failed, REPORTS)), ["P1"]);

	assert.deepEqual(
		rules(checkProof(makeRepo(minimal), REPORTS)),
		["P1"],
		"no reports at all",
	);

	const proposed = withReport(junit(testcase("unrelated")), {
		...minimal,
		"core/auth/SPEC.md": spec(
			"AUTH",
			requirement("AUTH-R001", { Status: "proposed" }),
		),
	});
	assert.deepEqual(
		checkProof(proposed, REPORTS),
		[],
		"proposed requirements are exempt",
	);
});

test("[CHECKS-R008] a requirement tag on a test must point at a requirement that exists", () => {
	const repo = withReport(
		junit(
			testcase("[AUTH-R001] signs a user in"),
			testcase("[AUTH-R999] does something else"),
		),
	);
	const findings = checkProof(repo, REPORTS);
	assert.deepEqual(rules(findings), ["P2"]);
	assert.equal(findings[0].requirement, "AUTH-R999");
});

test("[CHECKS-R009] every golden test must carry a requirement tag", () => {
	const byFile = withReport(
		junit(
			testcase("[AUTH-R001] signs a user in", {
				file: "/repo/core/auth/tests/golden/a.test.ts",
			}),
			testcase("stays signed in", {
				file: "/repo/core/auth/tests/golden/a.test.ts",
			}),
			testcase("a unit test needs no tag", {
				file: "/repo/core/auth/tests/unit.test.ts",
			}),
		),
	);
	assert.deepEqual(rules(checkProof(byFile, REPORTS)), ["P3"]);

	const byClassname = withReport(
		junit(
			testcase("[AUTH-R001] signs a user in"),
			'<testcase name="stays signed in" classname="core.auth.tests.golden.test_session"/>',
		),
	);
	assert.deepEqual(rules(checkProof(byClassname, REPORTS)), ["P3"]);
});
