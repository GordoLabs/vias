// What the tools read: modules and their specs, decision records, personas and skills.
// Every function loads from disk when called, so an answer is never older than the files.
import { readFileSync, realpathSync } from "node:fs";
import { join, sep } from "node:path";
import { asString, parseFrontmatter } from "../../../checks/src/frontmatter.ts";
import {
	type LoadedSpec,
	loadRepo,
	type Repo,
} from "../../../checks/src/load.ts";
import { isDir, list, PLATFORM_DIR } from "../../../checks/src/repo.ts";
import {
	ADR_ID,
	FIELD_LINE,
	type Requirement,
	splitList,
} from "../../../checks/src/spec.ts";

/** A refusal the caller can act on: the message says what was wrong and which tool lists valid values. */
export class ToolError extends Error {}

/** `platform` is this repository; `app` is an app's repository with the platform pinned under `.platform/`. */
export type Layout = "platform" | "app";

/** Where a file comes from: the repository the server was started on, or the platform checkout pinned inside an app. */
export type Source = "repository" | "platform";

export interface ModuleSummary {
	name: string;
	tier: string;
	/** Repo-relative directory; `.` when the repository itself is the module. */
	dir: string;
	source: Source;
	spec_file: string;
	has_spec: boolean;
	requirements: { active: number; proposed: number; total: number };
}

export interface RequirementView {
	id: string;
	module: string;
	title: string;
	personas: string[];
	outcome: string;
	kind: string;
	status: string;
	budget: string | null;
	why: string[];
	statement: string;
	file: string;
	line: number;
}

export interface DecisionSummary {
	id: string;
	title: string;
	status: string;
	source: Source;
	file: string;
}

export interface PersonaView {
	id: string;
	name: string;
	tier: string;
	owner: string | null;
	confidence: string;
	who: string;
	wants: string;
	file: string;
}

export interface SkillSummary {
	name: string;
	description: string;
	tiers: string[];
	file: string;
}

interface LocatedSpec {
	spec: LoadedSpec;
	source: Source;
	/** Prefix that turns the spec's own repo-relative paths into paths from the root. */
	base: string;
}

interface View {
	layout: Layout;
	repo: Repo;
	specs: LocatedSpec[];
}

const SKILL_NAME = /^[a-z0-9][a-z0-9-]*$/;
const ADR_FILE = /^(\d{4})-.+\.md$/;

function load(root: string): View {
	const repo = loadRepo(root);
	const specs = repo.specs.map(
		(spec): LocatedSpec => ({ spec, source: "repository", base: "" }),
	);
	const app = repo.modules.some((module) => module.dir === "");
	if (app && isDir(join(root, PLATFORM_DIR))) {
		// An app builds on Core and the packs, so their specs are part of what it can ask about.
		for (const spec of loadRepo(join(root, PLATFORM_DIR)).specs) {
			specs.push({ spec, source: "platform", base: `${PLATFORM_DIR}/` });
		}
	}
	return { layout: app ? "app" : "platform", repo, specs };
}

/**
 * Reads a repo-relative file, or returns undefined when it does not exist or
 * when following links takes it outside the root.
 */
function readInside(root: string, path: string): string | undefined {
	try {
		const base = realpathSync(root);
		const real = realpathSync(join(root, path));
		if (!real.startsWith(base + sep)) return undefined;
		return readFileSync(real, "utf8");
	} catch {
		return undefined;
	}
}

function dirOf(located: LocatedSpec): string {
	const dir = located.spec.module.dir;
	return dir === "" ? "." : `${located.base}${dir}`;
}

function summarize(located: LocatedSpec): ModuleSummary {
	const requirements = located.spec.parsed?.requirements ?? [];
	const count = (status: string) =>
		requirements.filter((req) => req.fields.Status === status).length;
	return {
		name: located.spec.module.name,
		tier: located.spec.module.tier,
		dir: dirOf(located),
		source: located.source,
		spec_file: `${located.base}${located.spec.file}`,
		has_spec: located.spec.parsed !== undefined,
		requirements: {
			active: count("active"),
			proposed: count("proposed"),
			total: requirements.length,
		},
	};
}

function viewRequirement(
	req: Requirement,
	located: LocatedSpec,
): RequirementView {
	return {
		id: req.id,
		module: located.spec.module.name,
		title: req.title,
		personas: splitList(req.fields.Persona),
		outcome: req.fields.Outcome ?? "",
		kind: req.fields.Kind ?? "",
		status: req.fields.Status ?? "",
		budget: req.fields.Budget ?? null,
		why: splitList(req.fields.Why),
		statement: req.statement,
		file: `${located.base}${located.spec.file}`,
		line: req.line,
	};
}

export function listModules(root: string): {
	layout: Layout;
	modules: ModuleSummary[];
} {
	const view = load(root);
	return { layout: view.layout, modules: view.specs.map(summarize) };
}

export function getSpec(
	root: string,
	name: string,
): { module: ModuleSummary; prefix: string; requirements: RequirementView[] } {
	const view = load(root);
	const wanted = name.replace(/\/+$/, "");
	// A directory names exactly one module; a bare name can match one in the app and one in the platform.
	let matches = view.specs.filter((located) => dirOf(located) === wanted);
	if (matches.length === 0) {
		matches = view.specs.filter(
			(located) => located.spec.module.name === wanted,
		);
	}
	if (matches.length === 0) {
		throw new ToolError(
			`No module is named \`${name}\`. Call list_modules for the modules in this repository.`,
		);
	}
	if (matches.length > 1) {
		throw new ToolError(
			`More than one module is named \`${name}\`. Pass its directory instead: ${matches.map(dirOf).join(", ")}. list_modules shows every module's directory.`,
		);
	}
	const [located] = matches;
	return {
		module: summarize(located),
		prefix: located.spec.parsed?.prefix ?? "",
		requirements: (located.spec.parsed?.requirements ?? []).map((req) =>
			viewRequirement(req, located),
		),
	};
}

export function getRequirement(root: string, id: string): RequirementView {
	for (const located of load(root).specs) {
		const req = located.spec.parsed?.requirements.find(
			(candidate) => candidate.id === id,
		);
		if (req) return viewRequirement(req, located);
	}
	throw new ToolError(
		`No requirement has the ID \`${id}\`. Call list_modules to find the module, then get_spec for its requirement IDs.`,
	);
}

interface LocatedDecision extends DecisionSummary {
	text: string;
}

function loadDecisions(root: string): LocatedDecision[] {
	const view = load(root);
	const dirs: [string, Source][] = [["docs/adr", "repository"]];
	if (view.layout === "app")
		dirs.push([`${PLATFORM_DIR}/docs/adr`, "platform"]);
	const decisions: LocatedDecision[] = [];
	for (const [dir, source] of dirs) {
		for (const name of list(root, dir)) {
			const match = ADR_FILE.exec(name);
			const file = `${dir}/${name}`;
			const text = match ? readInside(root, file) : undefined;
			if (!match || text === undefined) continue;
			const id = `ADR-${match[1]}`;
			// An app's own record wins over a platform record with the same number.
			if (decisions.some((decision) => decision.id === id)) continue;
			const heading = /^#\s+(?:ADR-\d{4}:\s*)?(.+)$/m.exec(text);
			const status = /^\*\*Status:\*\*\s*(.*)$/m.exec(text);
			decisions.push({
				id,
				title: heading?.[1].trim() ?? name,
				status: status?.[1].trim() ?? "",
				source,
				file,
				text,
			});
		}
	}
	return decisions.sort((a, b) => a.id.localeCompare(b.id));
}

export function listDecisions(root: string): { decisions: DecisionSummary[] } {
	return {
		decisions: loadDecisions(root).map(
			({ text: _text, ...summary }) => summary,
		),
	};
}

export function getDecision(
	root: string,
	id: string,
): DecisionSummary & { text: string } {
	const decision = ADR_ID.test(id)
		? loadDecisions(root).find((candidate) => candidate.id === id)
		: undefined;
	if (!decision) {
		throw new ToolError(
			`No decision record has the ID \`${id}\` (an ID looks like ADR-0005). Call list_decisions for the records in this repository.`,
		);
	}
	return decision;
}

export function listPersonas(root: string): { personas: PersonaView[] } {
	const personas: PersonaView[] = [];
	for (const persona of load(root).repo.personas) {
		const front = parseFrontmatter(readInside(root, persona.file) ?? "");
		if (!front) continue;
		const body: Record<string, string> = {};
		for (const line of front.body.split(/\r?\n/)) {
			const field = FIELD_LINE.exec(line.trim());
			if (field) body[field[1]] = field[2];
		}
		personas.push({
			id: persona.id,
			name: asString(front.data.name),
			tier: persona.tier,
			owner: persona.owner ?? null,
			confidence: asString(front.data.confidence),
			who: body.Who ?? "",
			wants: body.Wants ?? "",
			file: persona.file,
		});
	}
	return { personas };
}

interface LocatedSkill extends SkillSummary {
	text: string;
}

function loadSkills(root: string): LocatedSkill[] {
	const skills: LocatedSkill[] = [];
	for (const name of list(root, "skills")) {
		if (!SKILL_NAME.test(name)) continue;
		const file = `skills/${name}/SKILL.md`;
		const text = readInside(root, file);
		if (text === undefined) continue;
		const front = parseFrontmatter(text);
		// `tiers` sits under `metadata:`, one level deeper than the front matter parser reads.
		const header = text.slice(0, text.length - (front?.body.length ?? 0));
		const tiers = /^[ \t]+tiers:[ \t]*(.*)$/m.exec(front ? header : "");
		skills.push({
			name,
			description: asString(front?.data.description),
			tiers: splitList(tiers?.[1]),
			file,
			text,
		});
	}
	return skills;
}

export function listSkills(root: string): { skills: SkillSummary[] } {
	return {
		skills: loadSkills(root).map(({ text: _text, ...summary }) => summary),
	};
}

export function getSkill(
	root: string,
	name: string,
): SkillSummary & { text: string } {
	const skill = SKILL_NAME.test(name)
		? loadSkills(root).find((candidate) => candidate.name === name)
		: undefined;
	if (!skill) {
		throw new ToolError(
			`No skill is named \`${name}\`. Call list_skills for the skills in this repository.`,
		);
	}
	return skill;
}
