import { asString, parseFrontmatter } from "./frontmatter.ts";
import { type Finding, findModules, list, type Module, read } from "./repo.ts";
import {
	FIELD_LINE,
	type ParsedSpec,
	PERSONA_ID,
	parseSpec,
	type Requirement,
} from "./spec.ts";

export interface Persona {
	id: string;
	file: string;
	/** The tier that owns the persona, and the pack or tenant name for those tiers. */
	tier: "core" | "pack" | "tenant";
	owner?: string;
}

export interface LoadedSpec {
	module: Module;
	file: string;
	/** Undefined when the module has no SPEC.md. */
	parsed?: ParsedSpec;
}

export interface Repo {
	root: string;
	modules: Module[];
	specs: LoadedSpec[];
	personas: Persona[];
	personaFindings: Finding[];
	retired: Set<string>;
	adrs: Set<string>;
}

export interface LocatedRequirement {
	req: Requirement;
	spec: LoadedSpec;
}

export function loadRepo(root: string): Repo {
	const modules = findModules(root);
	const specs = modules.map((module): LoadedSpec => {
		const file = `${module.dir}/SPEC.md`;
		const text = read(root, file);
		return {
			module,
			file,
			parsed: text === undefined ? undefined : parseSpec(text, file),
		};
	});

	const personas: Persona[] = [];
	const personaFindings: Finding[] = [];
	loadPersonas(root, "personas", { tier: "core" }, personas, personaFindings);
	for (const module of modules) {
		if (module.tier !== "pack" && module.tier !== "tenant") continue;
		const scope = { tier: module.tier, owner: module.name };
		loadPersonas(
			root,
			`${module.dir}/personas`,
			scope,
			personas,
			personaFindings,
		);
	}

	const retired = new Set(
		(read(root, "spec/retired-ids.txt") ?? "")
			.split(/\r?\n/)
			.map((line) => line.replace(/#.*/, "").trim())
			.filter((line) => line !== ""),
	);

	const adrs = new Set<string>();
	for (const name of list(root, "docs/adr")) {
		const match = /^(\d{4})-.+\.md$/.exec(name);
		if (match) adrs.add(`ADR-${match[1]}`);
	}

	return { root, modules, specs, personas, personaFindings, retired, adrs };
}

export function allRequirements(repo: Repo): LocatedRequirement[] {
	return repo.specs.flatMap((spec) =>
		(spec.parsed?.requirements ?? []).map((req) => ({ req, spec })),
	);
}

function loadPersonas(
	root: string,
	dir: string,
	scope: Pick<Persona, "tier" | "owner">,
	personas: Persona[],
	findings: Finding[],
): void {
	for (const name of list(root, dir)) {
		if (!name.endsWith(".md") || name === "README.md") continue;
		const file = `${dir}/${name}`;
		const u1 = (message: string) =>
			findings.push({ rule: "U1", level: "error", message, file });

		const front = parseFrontmatter(read(root, file) ?? "");
		if (!front) {
			u1("persona file must start with front matter (id, name, confidence)");
			continue;
		}
		const id = asString(front.data.id);
		if (!PERSONA_ID.test(id)) {
			u1("`id` must be an upper-case persona ID such as TEAM-LEAD");
			continue;
		}
		if (name !== `${id}.md`)
			u1(`file must be named \`${id}.md\` to match its id`);
		if (asString(front.data.name) === "") u1("missing `name`");
		const confidence = asString(front.data.confidence);
		if (confidence !== "assumed" && confidence !== "observed") {
			u1("`confidence` must be `assumed` or `observed`");
		}
		const body: Record<string, string> = {};
		for (const line of front.body.split(/\r?\n/)) {
			const field = FIELD_LINE.exec(line.trim());
			if (field) body[field[1]] = field[2];
		}
		if (!body.Who) u1("missing `**Who:**`");
		if (!body.Wants) u1("missing `**Wants:**`");

		const existing = personas.find((persona) => persona.id === id);
		if (existing) {
			u1(`persona ID \`${id}\` is already defined in ${existing.file}`);
			continue;
		}
		personas.push({ id, file, ...scope });
	}
}
