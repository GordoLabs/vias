// The tools the server offers: what each is called, what it tells an agent, and what it runs.
import { CHECK_COMMANDS, DEFAULT_COMMANDS, runChecks } from "./checks.ts";
import {
	getDecision,
	getRequirement,
	getSkill,
	getSpec,
	listDecisions,
	listModules,
	listPersonas,
	listSkills,
	ToolError,
} from "./repository.ts";

type Args = Record<string, unknown>;

export interface Tool {
	name: string;
	description: string;
	inputSchema: {
		type: "object";
		properties: Record<string, object>;
		required?: string[];
		additionalProperties: false;
	};
	annotations: {
		readOnlyHint: boolean;
		destructiveHint?: boolean;
		idempotentHint?: boolean;
		openWorldHint: boolean;
	};
	run(root: string, args: Args): object | Promise<object>;
}

const READ_ONLY = { readOnlyHint: true, openWorldHint: false };

function noInput(): Tool["inputSchema"] {
	return { type: "object", properties: {}, additionalProperties: false };
}

function oneString(name: string, description: string): Tool["inputSchema"] {
	return {
		type: "object",
		properties: { [name]: { type: "string", description } },
		required: [name],
		additionalProperties: false,
	};
}

/** Refuses any argument the tool does not declare, so nothing undeclared can reach a file path or a command line. */
function only(tool: Tool, args: Args): void {
	const known = Object.keys(tool.inputSchema.properties);
	for (const key of Object.keys(args)) {
		if (!known.includes(key)) {
			throw new ToolError(
				`${tool.name} does not take \`${key}\`. It takes ${known.length === 0 ? "no arguments" : known.map((name) => `\`${name}\``).join(", ")}.`,
			);
		}
	}
}

function text(tool: Tool, args: Args, key: string): string {
	const value = args[key];
	if (typeof value !== "string" || value.trim() === "") {
		throw new ToolError(`${tool.name} needs \`${key}\`, a non-empty string.`);
	}
	return value.trim();
}

function commands(args: Args): string[] {
	const given = args.commands ?? DEFAULT_COMMANDS;
	const valid =
		Array.isArray(given) &&
		given.length > 0 &&
		given.every((command) => CHECK_COMMANDS.includes(command));
	if (!valid) {
		throw new ToolError(
			`run_checks takes \`commands\`, a list of one or more of: ${CHECK_COMMANDS.join(", ")}. Nothing else is passed to the check CLI.`,
		);
	}
	return given;
}

export const TOOLS: Tool[] = [
	{
		name: "list_modules",
		description:
			"Lists every module visible from this repository with its tier (core, pack, app, tool), its directory, and how many requirements it has by status (active, proposed). In an app's repository this is the app itself plus the modules of the pinned platform. Call this first to find the module name that get_spec takes.",
		inputSchema: noInput(),
		annotations: READ_ONLY,
		run: (root) => listModules(root),
	},
	{
		name: "get_spec",
		description:
			"Returns one module's SPEC.md as data: every requirement with its id, title, personas, outcome, kind, status, budget, why (decision record IDs) and statement. Use it before changing or building on a module, to learn what the module must do. An `active` requirement is proven by a passing test; a `proposed` one is not built yet.",
		inputSchema: oneString(
			"module",
			"A module name or directory from list_modules, such as `auth` or `core/auth`. Use `.` for an app's own repository.",
		),
		annotations: READ_ONLY,
		run(root, args) {
			return getSpec(root, text(this, args, "module"));
		},
	},
	{
		name: "get_requirement",
		description:
			"Returns one requirement by its ID, such as AUTH-R001, with the module it belongs to, its personas, outcome, kind, status, budget, why and statement, and the file and line where it is written. Use it when a test title, a change file or a check finding names a requirement ID.",
		inputSchema: oneString("id", "A requirement ID, such as `AUTH-R001`."),
		annotations: READ_ONLY,
		run(root, args) {
			return getRequirement(root, text(this, args, "id"));
		},
	},
	{
		name: "list_decisions",
		description:
			"Lists the decision records (ADRs) visible from this repository: id, title, status and file. In an app's repository this includes the pinned platform's records. Use it to find out whether a choice has already been made before making it again.",
		inputSchema: noInput(),
		annotations: READ_ONLY,
		run: (root) => listDecisions(root),
	},
	{
		name: "get_decision",
		description:
			"Returns the full text of one decision record by its ID, such as ADR-0005: context, decision, alternatives and consequences. Use it when a requirement's `why` names a record, or before departing from one.",
		inputSchema: oneString(
			"id",
			"A decision record ID from list_decisions, such as `ADR-0005`.",
		),
		annotations: READ_ONLY,
		run(root, args) {
			return getDecision(root, text(this, args, "id"));
		},
	},
	{
		name: "list_personas",
		description:
			"Lists the personas requirements are written for: id, name, who they are, what they want, the tier that owns them and whether they are assumed or observed. Use it when writing a requirement, to name a persona that exists.",
		inputSchema: noInput(),
		annotations: READ_ONLY,
		run: (root) => listPersonas(root),
	},
	{
		name: "list_skills",
		description:
			"Lists the builder skills under `skills/`: name, description (what the skill does and when to use it) and the tiers it applies to. Use it at the start of a task to pick the skill for the job, then read it with get_skill.",
		inputSchema: noInput(),
		annotations: READ_ONLY,
		run: (root) => listSkills(root),
	},
	{
		name: "get_skill",
		description:
			"Returns one skill's SKILL.md text, the step-by-step instructions for a job such as adding an entity or writing a spec, with its name, description and tiers. Follow the steps as written; files a skill refers to are under `skills/<name>/` in the repository.",
		inputSchema: oneString(
			"name",
			"A skill name from list_skills, such as `orient`.",
		),
		annotations: READ_ONLY,
		run(root, args) {
			return getSkill(root, text(this, args, "name"));
		},
	},
	{
		name: "run_checks",
		description:
			"Runs the check CLI on this repository and returns whether it passed, the error and warning counts, and every finding (rule, level, message, file, line, requirement). The answer is the same as `node checks/src/cli.ts <commands> --format json`. Commands: spec, boundaries, proof (needs the tests to have written JUnit reports), changes, drift, all. The default, `spec boundaries`, needs nothing installed. Use it after a change and before asking for review. It changes no files.",
		inputSchema: {
			type: "object",
			properties: {
				commands: {
					type: "array",
					items: { type: "string", enum: CHECK_COMMANDS },
					minItems: 1,
					description:
						"Which checks to run. Defaults to `spec` and `boundaries`.",
				},
			},
			additionalProperties: false,
		},
		// It starts a process, so it is not marked read-only, though the checks only read.
		annotations: {
			readOnlyHint: false,
			destructiveHint: false,
			idempotentHint: true,
			openWorldHint: false,
		},
		run: (root, args) => runChecks(root, commands(args)),
	},
];

export interface ToolResult {
	[key: string]: unknown;
	content: { type: "text"; text: string }[];
	structuredContent?: Record<string, unknown>;
	isError?: boolean;
}

/** Runs one tool. A refusal comes back as a tool error an agent can read and act on, never as a thrown error. */
export async function callTool(
	root: string,
	name: string,
	args: Args = {},
): Promise<ToolResult> {
	const tool = TOOLS.find((candidate) => candidate.name === name);
	try {
		if (!tool) {
			throw new ToolError(
				`No tool is named \`${name}\`. The tools are: ${TOOLS.map((candidate) => candidate.name).join(", ")}.`,
			);
		}
		only(tool, args);
		const data = { ...(await tool.run(root, args)) };
		return {
			content: [{ type: "text", text: JSON.stringify(data, null, 2) }],
			structuredContent: data,
		};
	} catch (error) {
		const message =
			error instanceof ToolError
				? error.message
				: `${name} failed: ${error instanceof Error ? error.message : String(error)}`;
		return { content: [{ type: "text", text: message }], isError: true };
	}
}
