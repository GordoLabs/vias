import assert from "node:assert/strict";
import { test } from "node:test";
import { run } from "../../../checks/src/cli.ts";
import { requirement, spec } from "../../../checks/tests/helpers.ts";
import { CHECK_COMMANDS } from "../../src/internal/checks.ts";
import { ask, connect, makePlatform, refusal } from "../helpers.ts";

function cli(root: string, ...commands: string[]) {
	return JSON.parse(run([...commands, "--format", "json"], root).stdout);
}

test("[MCP-R005] run_checks gives the same answer as the check CLI", async (t) => {
	// A pack requirement for a persona nobody defined (U2) and a Core file importing a pack (B1).
	const failing = makePlatform({
		"packs/ops/SPEC.md": spec(
			"OPS",
			requirement("OPS-R001", { Persona: "NOBODY" }),
		),
		"core/auth/src/index.ts": 'import "../../../packs/ops/src/index.ts";\n',
		"packs/ops/src/index.ts": "export {};\n",
	});
	const expected = cli(failing, "spec", "boundaries");
	assert.equal(expected.ok, false);
	assert.ok(expected.findings.length >= 2);

	const report = await ask(await connect(t, failing), "run_checks");
	assert.deepEqual(report, {
		passed: false,
		exit_code: 1,
		errors: expected.errors,
		warnings: expected.warnings,
		ran: ["spec", "boundaries"],
		skipped: expected.skipped,
		findings: expected.findings,
	});

	const passing = makePlatform();
	const client = await connect(t, passing);
	const clean = await ask(client, "run_checks", { commands: ["spec"] });
	assert.deepEqual(clean, {
		passed: true,
		exit_code: 0,
		errors: 0,
		warnings: 0,
		ran: ["spec"],
		skipped: [],
		findings: [],
	});

	// With no test reports, proof fails every active requirement, here as in the CLI.
	const proof = await ask(client, "run_checks", { commands: ["proof"] });
	assert.equal(proof.passed, false);
	assert.deepEqual(proof.findings, cli(passing, "proof").findings);
});

test("[MCP-R005] run_checks passes the check CLI its own commands and nothing else", async (t) => {
	const root = makePlatform();
	const client = await connect(t, root);

	// Every command the tool allows is one the CLI knows: exit code 2 would mean a usage mistake.
	for (const command of CHECK_COMMANDS) {
		assert.notEqual(run([command, "--format", "json"], root).code, 2, command);
	}
	const { tools } = await client.listTools();
	const schema = tools.find((tool) => tool.name === "run_checks");
	assert.deepEqual(schema?.inputSchema.properties?.commands, {
		type: "array",
		items: { type: "string", enum: CHECK_COMMANDS },
		minItems: 1,
		description: "Which checks to run. Defaults to `spec` and `boundaries`.",
	});

	for (const commands of [
		["spec", "--root", "/"],
		["--reports=/tmp"],
		["lint"],
		[],
		"spec",
		[["spec"]],
	]) {
		const message = await refusal(client, "run_checks", { commands });
		assert.match(message, /spec, boundaries, proof, changes, drift, all/);
	}
	assert.match(
		await refusal(client, "run_checks", { commands: ["spec"], root: "/" }),
		/does not take `root`/,
	);
});
