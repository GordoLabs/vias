import type { Persona, Repo } from "../load.ts";
import type { Finding, Module } from "../repo.ts";
import { prefixOf, splitList } from "../spec.ts";

/** A requirement may name personas from its own tier or a tier below it. */
function personaAllowed(persona: Persona, module: Module): boolean {
	if (persona.tier === "core") return true;
	if (persona.tier === "pack") return module.tier !== "core";
	if (persona.tier === "app")
		return module.tier === "app" && module.name === persona.owner;
	return module.tier === "tenant" && module.name === persona.owner;
}

/** Rules S1 to S3, P5, U1 and U2: the spec and persona files are well formed and consistent. */
export function checkSpec(repo: Repo): Finding[] {
	const findings: Finding[] = [...repo.personaFindings];
	const prefixOwner = new Map<string, string>();
	const idOwner = new Map<string, string>();

	for (const spec of repo.specs) {
		const { file, module, parsed } = spec;
		if (!parsed) {
			findings.push({
				rule: "S1",
				level: "error",
				message: `module ${module.dir || "at the repository root"} has no SPEC.md`,
				file,
			});
			continue;
		}
		findings.push(...parsed.findings);

		if (parsed.prefix !== "") {
			const owner = prefixOwner.get(parsed.prefix);
			if (owner) {
				findings.push({
					rule: "S2",
					level: "error",
					message: `prefix \`${parsed.prefix}\` is already used by ${owner}`,
					file,
					line: 1,
				});
			} else {
				prefixOwner.set(parsed.prefix, file);
			}
		}

		for (const req of parsed.requirements) {
			const add = (rule: string, message: string) =>
				findings.push({
					rule,
					level: "error",
					message,
					file,
					line: req.line,
					requirement: req.id,
				});

			if (parsed.prefix !== "" && prefixOf(req.id) !== parsed.prefix) {
				add("S2", `ID must use this module's prefix \`${parsed.prefix}\``);
			}
			const owner = idOwner.get(req.id);
			if (owner) add("S2", `ID is already used in ${owner}`);
			else idOwner.set(req.id, file);
			if (repo.retired.has(req.id)) {
				add(
					"S2",
					"ID is listed in spec/retired-ids.txt and must not be reused",
				);
			}

			for (const link of splitList(req.fields.Why)) {
				if (/^ADR-\d{4}$/.test(link) && !repo.adrs.has(link)) {
					add("S3", `\`Why\` points at ${link}, which is not in docs/adr`);
				}
			}

			if (req.fields.Status !== "active") continue;
			for (const id of splitList(req.fields.Persona)) {
				const persona = repo.personas.find((candidate) => candidate.id === id);
				if (!persona) {
					add("U2", `persona \`${id}\` does not exist`);
				} else if (!personaAllowed(persona, module)) {
					add(
						"U2",
						`persona \`${id}\` (${persona.file}) belongs to a higher tier than ${module.dir || module.name}`,
					);
				}
			}
		}
	}
	return findings;
}
