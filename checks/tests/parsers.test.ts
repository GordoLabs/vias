import assert from "node:assert/strict";
import { test } from "node:test";
// The TypeScript library the skill scripts use (checks/lib). The binary's own
// parsers have their unit tests in checks/src, run by `cargo test`.
import { asList, parseFrontmatter } from "../lib/frontmatter.ts";
import { parseBudget, parseSpec } from "../lib/spec.ts";

test("front matter reads scalars, quoted strings and inline lists", () => {
	const front = parseFrontmatter(
		'---\nid: A\nnote: "x: y"\nlist: [A, "B", C]\nempty: []\n---\nbody\n',
	);
	assert.deepEqual(front?.data, {
		id: "A",
		note: "x: y",
		list: ["A", "B", "C"],
		empty: [],
	});
	assert.equal(front?.body, "body\n");
	assert.equal(front?.bodyLine, 7);
	assert.deepEqual(asList("A"), ["A"]);
	assert.equal(parseFrontmatter("no front matter"), undefined);
});

test("a spec ignores fenced examples and joins wrapped field lines", () => {
	const text = [
		"---",
		"prefix: A",
		"---",
		"## Section",
		"```markdown",
		"### NOT-R001: inside a code fence",
		"```",
		"### A-R001: Title",
		"**Persona:** USER",
		"**Outcome:** A user can do",
		"the thing.",
		"**Kind:** behavior",
		"**Status:** active",
		"",
		"First line.",
		"Second line.",
	].join("\n");
	const parsed = parseSpec(text, "SPEC.md");
	assert.deepEqual(parsed.findings, []);
	assert.equal(parsed.requirements.length, 1);
	assert.equal(parsed.requirements[0].line, 8);
	assert.equal(
		parsed.requirements[0].fields.Outcome,
		"A user can do the thing.",
	);
	assert.equal(parsed.requirements[0].statement, "First line.\nSecond line.");
});

test("a budget splits into metric, threshold and conditions", () => {
	assert.deepEqual(
		parseBudget(
			"p95 response under 300 ms, 50 concurrent users, reference dataset",
		),
		{
			metric: "p95 response",
			comparator: "under",
			threshold: 300,
			unit: "ms",
			conditions: "50 concurrent users, reference dataset",
		},
	);
});

test("a budget with a thousands separator does not parse", () => {
	assert.equal(
		parseBudget("p95 response under 1,000 ms, 50 concurrent users"),
		undefined,
	);
	assert.equal(
		parseBudget("p95 response under 1000 ms, 50 concurrent users")?.threshold,
		1000,
	);
});
