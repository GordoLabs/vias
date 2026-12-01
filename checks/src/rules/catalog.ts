import { asList, asString, parseFrontmatter } from "../frontmatter.ts";
import type { Repo } from "../load.ts";
import { type Finding, list, read } from "../repo.ts";

/** Where catalog entries live, one file per entry (ADR-0008). */
export const CATALOG_DIR = "catalog/entries";

const REQUIRED = [
	"id",
	"kind",
	"origin",
	"repository",
	"pin",
	"license",
	"access",
];

const CLOSED: Record<string, string[]> = {
	kind: ["platform", "app", "library", "tool", "service"],
	origin: ["ours", "open-source"],
	relationship: ["use", "contribute", "fork"],
	agreement: ["none", "cla", "dco"],
	"cla-signed": ["yes", "no"],
	"bot-sign-off": ["yes", "no"],
	automated: ["allowed", "disclosed", "forbidden", "unknown"],
};

/** The catalog requirement each rule proves. */
const REQUIREMENT: Record<string, string> = {
	E1: "CATALOG-R002",
	E2: "CATALOG-R003",
	E3: "CATALOG-R004",
	E4: "CATALOG-R005",
	E5: "CATALOG-R006",
};

export const LICENSE_ALLOW_LIST = [
	"MIT",
	"BSD-2-Clause",
	"BSD-3-Clause",
	"Apache-2.0",
	"ISC",
	"PostgreSQL",
	"FSL-1.1-ALv2",
];

/** A full commit hash, or a tag that carries a version number such as `v1.7.29` or `REL_16_4`. */
export function isPin(pin: string): boolean {
	return /^[0-9a-f]{40}$/.test(pin) || /\d+[._]\d+/.test(pin);
}

/** Rules E1 to E5: every catalog entry is well formed, pinned, licensed and explained. */
export function checkCatalog(repo: Repo): Finding[] {
	const findings: Finding[] = [];
	const owners = new Map<string, string>();

	for (const name of list(repo.root, CATALOG_DIR)) {
		if (!name.endsWith(".md")) continue;
		const file = `${CATALOG_DIR}/${name}`;
		const add = (rule: string, message: string) =>
			findings.push({
				rule,
				level: "error",
				message,
				file,
				line: 1,
				requirement: REQUIREMENT[rule],
			});

		const parsed = parseFrontmatter(read(repo.root, file) ?? "");
		if (!parsed) {
			add("E1", "entry has no front matter");
			continue;
		}
		const field = (key: string) => asString(parsed.data[key]);
		const why = asList(parsed.data.why).filter((link) => link !== "");

		for (const key of REQUIRED) {
			if (field(key) === "") add("E1", `entry has no \`${key}\``);
		}
		for (const [key, allowed] of Object.entries(CLOSED)) {
			const value = field(key);
			if (value !== "" && !allowed.includes(value)) {
				add(
					"E1",
					`\`${key}\` is \`${value}\`; expected one of ${allowed.join(", ")}`,
				);
			}
		}

		const id = field("id");
		if (id !== "") {
			if (`${id}.md` !== name)
				add("E1", `\`id\` is \`${id}\` but the file is ${name}`);
			const owner = owners.get(id);
			if (owner) add("E1", `\`id\` \`${id}\` is already used by ${owner}`);
			else owners.set(id, file);
		}

		const relationship = field("relationship");
		if (field("origin") === "open-source" && relationship === "") {
			add("E1", "an open source entry needs a `relationship`");
		}
		if (field("origin") === "ours" && relationship !== "") {
			add("E1", "an entry of ours has no `relationship`");
		}
		if (
			(relationship === "contribute" || relationship === "fork") &&
			field("fork") === ""
		) {
			add("E1", `a \`${relationship}\` entry needs a \`fork\` repository`);
		}
		for (const link of why) {
			if (!/^ADR-\d{4}$/.test(link)) {
				add("E1", `\`why\` entry \`${link}\` is not a decision record ID`);
			} else if (!repo.adrs.has(link)) {
				add("E1", `\`why\` points at ${link}, which is not in docs/adr`);
			}
		}

		const pin = field("pin");
		if (pin !== "" && !isPin(pin)) {
			add(
				"E2",
				`pin \`${pin}\` is neither a full commit hash nor a version tag`,
			);
		}

		const access = field("access");
		if (access !== "" && access !== "public" && access !== "granted") {
			add("E3", `\`access\` is \`${access}\`; expected public or granted`);
		}

		const license = field("license");
		if (
			license !== "" &&
			!LICENSE_ALLOW_LIST.includes(license) &&
			why.length === 0
		) {
			add(
				"E4",
				`license \`${license}\` is not on the allow-list, and no decision record accepts it in \`why\``,
			);
		}

		if (relationship === "fork" && why.length === 0) {
			add("E5", "a `fork` entry needs a decision record in `why` saying why");
		}
	}
	return findings;
}
