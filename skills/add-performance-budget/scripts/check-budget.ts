// Parses a performance budget with the check CLI's own parser (rule P5) and prints its parts.
// Usage, from the repository root: node skills/add-performance-budget/scripts/check-budget.ts "<budget text>"
// Exit code 0: the budget parses. 1: it does not. 2: usage mistake.
import { parseBudget } from "../../../checks/lib/spec.ts";

const text = process.argv[2]?.trim();
if (!text || process.argv.length > 3) {
	console.error('usage: check-budget.ts "<budget text>"');
	process.exit(2);
}

const budget = parseBudget(text);
if (!budget) {
	console.error(`does not parse: ${text}`);
	console.error(
		"a budget reads `<metric> <under|below|at most|within|over|above|at least> <number> <unit>, <conditions>`",
	);
	process.exit(1);
}
console.log(`metric:     ${budget.metric}`);
console.log(`comparator: ${budget.comparator}`);
console.log(`threshold:  ${budget.threshold}`);
console.log(`unit:       ${budget.unit}`);
console.log(`conditions: ${budget.conditions}`);
