import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

export type Level = "error" | "warning";

export interface Finding {
	rule: string;
	level: Level;
	message: string;
	file?: string;
	line?: number;
	requirement?: string;
}

export type Tier = "core" | "pack" | "tenant" | "tool";

export interface Module {
	name: string;
	tier: Tier;
	/** Repo-relative path with forward slashes, e.g. `core/auth`. */
	dir: string;
}

/** Top-level directories whose children are modules, and the tier they belong to. */
export const TIER_DIRS: Record<string, Tier> = {
	core: "core",
	packs: "pack",
	tenants: "tenant",
};

/** Top-level directories that are themselves a module. */
export const TOOL_MODULES = ["checks", "mcp", "builder"];

const SKIP_DIRS = new Set([
	"node_modules",
	".git",
	".reports",
	"dist",
	"build",
	"target",
	".venv",
	"__pycache__",
]);

export function isDir(path: string): boolean {
	try {
		return statSync(path).isDirectory();
	} catch {
		return false;
	}
}

export function read(root: string, path: string): string | undefined {
	try {
		return readFileSync(join(root, path), "utf8");
	} catch {
		return undefined;
	}
}

/** Names of the entries in a repo-relative directory, sorted. Empty if it does not exist. */
export function list(root: string, dir: string): string[] {
	try {
		return readdirSync(join(root, dir)).sort();
	} catch {
		return [];
	}
}

/** Every file under a repo-relative directory, as sorted repo-relative paths. */
export function walk(root: string, dir: string): string[] {
	const files: string[] = [];
	for (const name of list(root, dir)) {
		const path = dir === "" ? name : `${dir}/${name}`;
		if (isDir(join(root, path))) {
			if (!SKIP_DIRS.has(name)) files.push(...walk(root, path));
		} else {
			files.push(path);
		}
	}
	return files;
}

export function findModules(root: string): Module[] {
	const modules: Module[] = [];
	for (const [dir, tier] of Object.entries(TIER_DIRS)) {
		for (const name of list(root, dir)) {
			if (name.startsWith(".") || !isDir(join(root, dir, name))) continue;
			modules.push({ name, tier, dir: `${dir}/${name}` });
		}
	}
	for (const name of TOOL_MODULES) {
		if (isDir(join(root, name)))
			modules.push({ name, tier: "tool", dir: name });
	}
	return modules;
}

/** 1-based line number of a character offset. */
export function lineAt(text: string, index: number): number {
	let line = 1;
	for (let i = 0; i < index && i < text.length; i++) {
		if (text[i] === "\n") line++;
	}
	return line;
}
