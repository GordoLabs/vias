import { parseFrontmatter } from "./frontmatter.ts";
import type { Finding } from "./repo.ts";

const ID_BODY = "[A-Z][A-Z0-9]*(?:-[A-Z0-9]+)*";
export const PREFIX_PATTERN = new RegExp(`^${ID_BODY}$`);
export const REQUIREMENT_ID = new RegExp(`^${ID_BODY}-R\\d{3,}$`);
export const PERSONA_ID = PREFIX_PATTERN;
export const ADR_ID = /^ADR-\d{4}$/;

export const FIELD_LINE = /^\*\*([A-Za-z]+):\*\*\s*(.*)$/;
const FIELDS = [
	"Persona",
	"Outcome",
	"Kind",
	"Budget",
	"Status",
	"Why",
	"Overridable",
	"Overrides",
];

export interface Requirement {
	id: string;
	title: string;
	line: number;
	fields: Record<string, string>;
	statement: string;
}

export interface ParsedSpec {
	prefix: string;
	requirements: Requirement[];
	findings: Finding[];
}

export interface Budget {
	metric: string;
	comparator: string;
	threshold: number;
	unit: string;
	conditions: string;
}

export function splitList(value: string | undefined): string[] {
	return (value ?? "")
		.split(",")
		.map((item) => item.trim())
		.filter((item) => item !== "");
}

/** The module prefix of a requirement ID: everything before the final `-R<digits>`. */
export function prefixOf(id: string): string {
	return id.slice(0, id.lastIndexOf("-R"));
}

/**
 * A budget is `<metric> <comparator> <number> <unit>, <conditions>`. The comma
 * must be followed by a space, so `1,000 ms` is rejected instead of read as 1.
 */
export function parseBudget(text: string): Budget | undefined {
	const match =
		/^(.+?)\s+(under|below|at most|within|over|above|at least)\s+(\d+(?:\.\d+)?)\s*([^\s,]*)\s*,\s+(\S.*)$/i.exec(
			text.trim(),
		);
	if (!match) return undefined;
	return {
		metric: match[1],
		comparator: match[2].toLowerCase(),
		threshold: Number(match[3]),
		unit: match[4],
		conditions: match[5],
	};
}

/** The text that defines a requirement's meaning, used to tell whether it was edited. */
export function fingerprint(req: Requirement): string {
	const fields = Object.keys(req.fields)
		.sort()
		.map((key) => `${key}=${req.fields[key]}`);
	return [req.title, ...fields, req.statement]
		.join("\n")
		.replace(/\s+/g, " ")
		.trim();
}

/**
 * Parses a SPEC.md. Structure problems are reported as S1 findings (P5 for
 * budgets, S3 for malformed decision links); the requirements that could be
 * read are returned either way.
 */
export function parseSpec(text: string, file: string): ParsedSpec {
	const findings: Finding[] = [];
	const requirements: Requirement[] = [];
	const s1 = (message: string, line?: number, requirement?: string) =>
		findings.push({
			rule: "S1",
			level: "error",
			message,
			file,
			line,
			requirement,
		});

	const front = parseFrontmatter(text);
	const prefix =
		typeof front?.data.prefix === "string" ? front.data.prefix : "";
	if (!front) {
		s1("SPEC.md must start with front matter that sets `prefix`", 1);
	} else if (!PREFIX_PATTERN.test(prefix)) {
		s1(
			"front matter must set `prefix` to an upper-case module prefix such as ISSUES",
			1,
		);
	}

	const lines = (front?.body ?? text).split(/\r?\n/);
	const firstLine = front?.bodyLine ?? 1;
	let current: Requirement | undefined;
	let openField: string | undefined;
	let fenced = false;

	for (const [index, raw] of lines.entries()) {
		const line = raw.trim();
		const lineNo = firstLine + index;
		if (line.startsWith("```")) {
			fenced = !fenced;
			continue;
		}
		if (fenced) continue;

		if (/^#{1,2}\s/.test(line)) {
			current = undefined;
			continue;
		}
		if (line.startsWith("### ")) {
			const heading = /^###\s+(\S+):\s+(\S.*)$/.exec(line);
			if (!heading || !REQUIREMENT_ID.test(heading[1])) {
				s1(
					"every `###` heading must be `### <PREFIX>-R<number>: <title>`",
					lineNo,
				);
				current = undefined;
				continue;
			}
			current = {
				id: heading[1],
				title: heading[2],
				line: lineNo,
				fields: {},
				statement: "",
			};
			requirements.push(current);
			openField = undefined;
			continue;
		}
		if (!current) continue;

		if (line === "") {
			openField = undefined;
			continue;
		}
		const field = FIELD_LINE.exec(line);
		if (field) {
			const name = field[1];
			if (!FIELDS.includes(name)) {
				s1(
					`unknown field \`${name}\` (expected one of ${FIELDS.join(", ")})`,
					lineNo,
					current.id,
				);
			} else if (name in current.fields) {
				s1(`field \`${name}\` appears twice`, lineNo, current.id);
			} else {
				current.fields[name] = field[2];
				openField = name;
			}
			continue;
		}
		if (openField) {
			current.fields[openField] = `${current.fields[openField]} ${line}`.trim();
		} else {
			current.statement = `${current.statement}\n${line}`.trim();
		}
	}

	for (const req of requirements) {
		findings.push(...validate(req, file));
	}
	return { prefix, requirements, findings };
}

function validate(req: Requirement, file: string): Finding[] {
	const findings: Finding[] = [];
	const add = (rule: string, message: string) =>
		findings.push({
			rule,
			level: "error",
			message,
			file,
			line: req.line,
			requirement: req.id,
		});
	const { fields } = req;

	const personas = splitList(fields.Persona);
	if (personas.length === 0) add("S1", "missing `Persona`");
	for (const persona of personas) {
		if (!PERSONA_ID.test(persona))
			add("S1", `\`${persona}\` is not a persona ID`);
	}
	if (!fields.Outcome) add("S1", "missing `Outcome`");
	if (fields.Kind !== "behavior" && fields.Kind !== "performance") {
		add("S1", "`Kind` must be `behavior` or `performance`");
	}
	if (fields.Status !== "active" && fields.Status !== "proposed") {
		add("S1", "`Status` must be `active` or `proposed`");
	}
	if ("Overridable" in fields && !["yes", "no"].includes(fields.Overridable)) {
		add("S1", "`Overridable` must be `yes` or `no`");
	}
	if (fields.Kind === "behavior" && req.statement === "") {
		add("S1", "missing a statement below the fields");
	}
	if (fields.Kind === "performance") {
		if (!fields.Budget) {
			add("P5", "a performance requirement needs a `Budget`");
		} else if (!parseBudget(fields.Budget)) {
			add(
				"P5",
				"`Budget` must read `<metric> under <number> <unit>, <conditions>`, e.g. `p95 response under 300 ms, 50 concurrent users`",
			);
		}
	}
	for (const link of splitList(fields.Why)) {
		if (!ADR_ID.test(link))
			add(
				"S3",
				`\`Why\` entry \`${link}\` is not a decision record ID such as ADR-0007`,
			);
	}
	return findings;
}
