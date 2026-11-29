import { posix } from "node:path";
import type { Repo } from "../load.ts";
import {
	type Finding,
	lineAt,
	type Module,
	read,
	TIER_DIRS,
	walk,
} from "../repo.ts";

type Language = "js" | "py" | "go" | "java";

const LANGUAGES: Record<string, Language> = {
	".ts": "js",
	".tsx": "js",
	".mts": "js",
	".cts": "js",
	".js": "js",
	".jsx": "js",
	".mjs": "js",
	".cjs": "js",
	".py": "py",
	".go": "go",
	".java": "java",
};

const RANK: Record<string, number> = { core: 0, pack: 1, app: 2, tenant: 3 };

interface Import {
	specifier: string;
	line: number;
}

/** Finds import specifiers with regular expressions: good enough to place a dependency, with no per-language toolchain. */
export function extractImports(language: Language, text: string): Import[] {
	const imports: Import[] = [];
	const collect = (
		pattern: RegExp,
		pick: (match: RegExpExecArray) => string[],
	) => {
		for (const match of text.matchAll(pattern)) {
			for (const specifier of pick(match)) {
				imports.push({ specifier, line: lineAt(text, match.index) });
			}
		}
	};
	const first = (match: RegExpExecArray) => [match[1]];

	if (language === "js") {
		collect(/\bfrom\s*["']([^"'\n]+)["']/g, first);
		collect(/\bimport\s*["']([^"'\n]+)["']/g, first);
		collect(/\b(?:import|require)\s*\(\s*["']([^"'\n]+)["']\s*\)/g, first);
	} else if (language === "py") {
		collect(/^[ \t]*from[ \t]+(\.*[\w.]*)[ \t]+import\b/gm, first);
		collect(/^[ \t]*import[ \t]+([^\n#]+)/gm, (match) =>
			match[1].split(",").map((part) => part.trim().split(/\s+/)[0]),
		);
	} else if (language === "go") {
		collect(/^[ \t]*import[ \t]+(?:[\w.]+[ \t]+)?"([^"\n]+)"/gm, first);
		collect(/^[ \t]*import[ \t]*\(([\s\S]*?)\)/gm, (match) =>
			[...match[1].matchAll(/"([^"\n]+)"/g)].map((inner) => inner[1]),
		);
	} else {
		collect(
			/^[ \t]*import[ \t]+(?:static[ \t]+)?([\w.]+?)(?:\.\*)?[ \t]*;/gm,
			first,
		);
	}
	return imports.filter((item) => item.specifier !== "");
}

interface Context {
	moduleDirs: Set<string>;
	/** npm package name to repo-relative directory, for packages inside the tiers. */
	packages: [string, string][];
}

/** Looks for `core/<module>`, `packs/<module>` or `tenants/<module>` inside a package or module path. */
function findTierPath(path: string, context: Context): string | undefined {
	const parts = path.split("/");
	for (let i = 0; i + 1 < parts.length; i++) {
		if (
			parts[i] in TIER_DIRS &&
			context.moduleDirs.has(`${parts[i]}/${parts[i + 1]}`)
		) {
			return parts.slice(i).join("/");
		}
	}
	return undefined;
}

/** Turns an import specifier into a repo-relative path, or undefined when it points outside the tiers. */
export function resolveImport(
	language: Language,
	specifier: string,
	file: string,
	context: Context,
): string | undefined {
	const here = posix.dirname(file);
	if (language === "js") {
		if (specifier.startsWith("."))
			return posix.normalize(posix.join(here, specifier));
		for (const [name, dir] of context.packages) {
			if (specifier === name || specifier.startsWith(`${name}/`)) {
				return dir + specifier.slice(name.length);
			}
		}
		return undefined;
	}
	if (language === "py" && specifier.startsWith(".")) {
		const dots = /^\.+/.exec(specifier)?.[0].length ?? 1;
		const up = "../".repeat(dots - 1);
		const rest = specifier.slice(dots).replaceAll(".", "/");
		return posix.normalize(posix.join(here, up, rest));
	}
	return findTierPath(
		language === "go" ? specifier : specifier.replaceAll(".", "/"),
		context,
	);
}

function moduleAt(path: string, modules: Module[]): Module | undefined {
	return modules.find(
		(module) => path === module.dir || path.startsWith(`${module.dir}/`),
	);
}

/**
 * The tier-boundary lint, the same placement rules in every language:
 * B1 a lower tier never imports a higher one, B2 tenants never import each
 * other, B3 no module imports another module's `internal/` code.
 */
export function checkBoundaries(repo: Repo): Finding[] {
	const findings: Finding[] = [];
	const modules = repo.modules.filter((module) => module.tier !== "tool");
	const context: Context = {
		moduleDirs: new Set(modules.map((module) => module.dir)),
		packages: [],
	};
	const files = Object.keys(TIER_DIRS).flatMap((dir) => walk(repo.root, dir));

	for (const file of files) {
		if (posix.basename(file) !== "package.json") continue;
		try {
			const name = JSON.parse(read(repo.root, file) ?? "{}").name;
			if (typeof name === "string")
				context.packages.push([name, posix.dirname(file)]);
		} catch {
			// An unreadable package.json cannot name a package to import.
		}
	}
	// Longest name first, so `@org/a-b` wins over `@org/a`.
	context.packages.sort((a, b) => b[0].length - a[0].length);

	for (const file of files) {
		const language = LANGUAGES[posix.extname(file)];
		const source = moduleAt(file, modules);
		if (!language || !source) continue;

		for (const item of extractImports(language, read(repo.root, file) ?? "")) {
			const targetPath = resolveImport(language, item.specifier, file, context);
			const target = targetPath && moduleAt(targetPath, modules);
			if (!targetPath || !target || target.dir === source.dir) continue;

			const add = (rule: string, message: string) =>
				findings.push({
					rule,
					level: "error",
					message: `${message} (import "${item.specifier}")`,
					file,
					line: item.line,
				});
			if (RANK[source.tier] < RANK[target.tier]) {
				add(
					"B1",
					`${source.dir} is ${source.tier} tier and must not import ${target.dir}, a ${target.tier}`,
				);
			}
			if (source.tier === "tenant" && target.tier === "tenant") {
				add(
					"B2",
					`tenant ${source.name} must not import tenant ${target.name}`,
				);
			}
			if (targetPath.slice(target.dir.length).split("/").includes("internal")) {
				add(
					"B3",
					`${source.dir} must not import internal code of ${target.dir}; use its public extension points`,
				);
			}
		}
	}
	return findings;
}
