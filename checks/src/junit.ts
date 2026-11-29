export interface TestCase {
	name: string;
	file?: string;
	classname?: string;
	status: "passed" | "failed" | "skipped";
	/** Requirement IDs claimed in the test's title, e.g. `[ISSUES-R012]`. */
	tags: string[];
	report: string;
}

const TAG = /\[([A-Z][A-Z0-9]*(?:-[A-Z0-9]+)*-R\d{3,})\]/g;

const ENTITIES: Record<string, string> = {
	lt: "<",
	gt: ">",
	amp: "&",
	quot: '"',
	apos: "'",
};

function decodeEntities(text: string): string {
	return text.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (whole, body: string) => {
		if (body.startsWith("#x") || body.startsWith("#X")) {
			return String.fromCodePoint(Number.parseInt(body.slice(2), 16));
		}
		if (body.startsWith("#"))
			return String.fromCodePoint(Number(body.slice(1)));
		return ENTITIES[body] ?? whole;
	});
}

function parseAttributes(tag: string): Record<string, string> {
	const attributes: Record<string, string> = {};
	for (const match of tag.matchAll(
		/([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g,
	)) {
		attributes[match[1]] = decodeEntities(match[2] ?? match[3] ?? "");
	}
	return attributes;
}

/** Index of the `>` that closes a start tag, skipping any inside quoted attribute values. */
function endOfTag(xml: string, from: number): number {
	let quote = "";
	for (let i = from; i < xml.length; i++) {
		const char = xml[i];
		if (quote !== "") {
			if (char === quote) quote = "";
		} else if (char === '"' || char === "'") {
			quote = char;
		} else if (char === ">") {
			return i;
		}
	}
	return xml.length;
}

/** Reads every `<testcase>` from a JUnit XML report, the one format all four test runners write. */
export function parseJUnit(source: string, report: string): TestCase[] {
	const xml = source
		.replace(/<!\[CDATA\[[\s\S]*?\]\]>/g, "")
		.replace(/<!--[\s\S]*?-->/g, "");
	const open = "<testcase";
	const cases: TestCase[] = [];
	let pos = 0;
	for (;;) {
		const start = xml.indexOf(open, pos);
		if (start < 0) break;
		const tagStart = start + open.length;
		if (!/[\s/>]/.test(xml[tagStart] ?? "")) {
			pos = tagStart;
			continue;
		}
		const tagEnd = endOfTag(xml, tagStart);
		const tag = xml.slice(tagStart, tagEnd);
		pos = tagEnd + 1;
		let body = "";
		if (!tag.trimEnd().endsWith("/")) {
			const close = xml.indexOf("</testcase>", pos);
			const bodyEnd = close < 0 ? xml.length : close;
			body = xml.slice(pos, bodyEnd);
			pos = bodyEnd;
		}
		const attributes = parseAttributes(tag);
		const name = attributes.name ?? "";
		let status: TestCase["status"] = "passed";
		if (/<skipped[\s/>]/.test(body)) status = "skipped";
		else if (/<(failure|error)[\s/>]/.test(body)) status = "failed";
		cases.push({
			name,
			file: attributes.file,
			classname: attributes.classname,
			status,
			tags: [...name.matchAll(TAG)].map((match) => match[1]),
			report,
		});
	}
	return cases;
}
