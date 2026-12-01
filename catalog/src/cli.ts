// The catalog sync (ADR-0008). Usage, from the repository root:
//   node catalog/src/cli.ts plan [--format json]   what the sync would do; changes nothing
//   node catalog/src/cli.ts apply [--base main]    opens pull requests for pin bumps and returns to `use`
import { resolve } from "node:path";
import { apply, exec } from "./apply.ts";
import { loadEntries } from "./entries.ts";
import { gh } from "./github.ts";
import { APPLIED, describe, plan } from "./plan.ts";

const USAGE = "usage: cli.ts plan|apply [--format text|json] [--base <branch>]";

function main(argv: string[]): number {
	const [command, ...rest] = argv;
	const options: Record<string, string> = {};
	for (let i = 0; i < rest.length; i += 2) {
		if (
			!["--format", "--base"].includes(rest[i]) ||
			rest[i + 1] === undefined
		) {
			console.error(USAGE);
			return 2;
		}
		options[rest[i]] = rest[i + 1];
	}
	if (command !== "plan" && command !== "apply") {
		console.error(USAGE);
		return 2;
	}

	const root = resolve(import.meta.dirname, "../..");
	const actions = plan(loadEntries(root), gh);
	const errors = actions.filter(
		(action) => action.kind === "problem" && action.level === "error",
	).length;

	if (options["--format"] === "json") {
		console.log(JSON.stringify({ errors, actions }, null, 2));
	} else {
		for (const action of actions) console.log(describe(action));
		const applied = actions.filter((action) => APPLIED.has(action.kind)).length;
		console.log(
			`${actions.length} action(s), ${errors} error(s); ${applied} the sync applies itself`,
		);
	}

	if (command === "apply") {
		for (const line of apply(actions, {
			root,
			exec,
			base: options["--base"] ?? "main",
		}))
			console.log(line);
	}
	return errors > 0 ? 1 : 0;
}

process.exitCode = main(process.argv.slice(2));
