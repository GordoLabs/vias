import assert from "node:assert/strict";
import { test } from "node:test";
import { requirement, spec } from "../../../checks/tests/helpers.ts";
import { report, run as vias } from "../../../checks/tests/vias.ts";
import { ask, connect, makePlatform, refusal } from "../helpers.ts";

function cli(root: string, ...commands: string[]) {
	return report(root, ...commands);
}

/** The commands `vias check` lists in its usage, `all` among them. */
function cliCommands(): string[] {
	const usage = vias(["check"]).stdout;
	const section = usage.slice(
		usage.indexOf("commands\n"),
		usage.indexOf("options\n"),
	);
	return [...section.matchAll(/^ {2}([a-z]+) /gm)].map((match) => match[1]);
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

	// The tool offers exactly the commands `vias check` lists, so a new one cannot be left out.
	const offered = cliCommands();
	assert.ok(
		offered.includes("catalog") && offered.includes("all"),
		offered.join(", "),
	);
	const { tools } = await client.listTools();
	const schema = tools.find((tool) => tool.name === "run_checks");
	assert.deepEqual(schema?.inputSchema.properties?.commands, {
		type: "array",
		items: { type: "string", enum: offered },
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
		assert.ok(message.includes(offered.join(", ")), message);
	}
	assert.match(
		await refusal(client, "run_checks", { commands: ["spec"], root: "/" }),
		/does not take `root`/,
	);
});
