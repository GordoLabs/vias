export type Value = string | string[];

export interface Frontmatter {
	data: Record<string, Value>;
	body: string;
	/** 1-based line number of the first body line in the original text. */
	bodyLine: number;
}

/**
 * Reads the small subset of YAML front matter the repo uses: `key: value`
 * lines, where a value is a scalar or an inline list such as `[A, B]`.
 */
export function parseFrontmatter(text: string): Frontmatter | undefined {
	const lines = text.split(/\r?\n/);
	if (lines[0]?.trim() !== "---") return undefined;
	const end = lines.findIndex((line, i) => i > 0 && line.trim() === "---");
	if (end < 0) return undefined;
	const data: Record<string, Value> = {};
	for (const line of lines.slice(1, end)) {
		const match = /^([A-Za-z][\w-]*):\s*(.*)$/.exec(line);
		if (match) data[match[1]] = parseValue(match[2]);
	}
	return { data, body: lines.slice(end + 1).join("\n"), bodyLine: end + 2 };
}

function unquote(raw: string): string {
	const text = raw.trim();
	const match = /^(["'])(.*)\1$/.exec(text);
	return match ? match[2] : text;
}

function parseValue(raw: string): Value {
	const text = raw.trim();
	if (text.startsWith("[") && text.endsWith("]")) {
		const inner = text.slice(1, -1).trim();
		return inner === "" ? [] : inner.split(",").map(unquote);
	}
	return unquote(text);
}

export function asList(value: Value | undefined): string[] {
	if (value === undefined || value === "") return [];
	return Array.isArray(value) ? value : [value];
}

export function asString(value: Value | undefined): string {
	return typeof value === "string" ? value : "";
}
