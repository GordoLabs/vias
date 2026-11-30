// Who may submit a contribution to an open source project, from its recorded contribution policy (CATALOG-R013).
import type { Entry } from "./entries.ts";

export type Submission =
	/** The sync submits from the bot account, disclosing it was prepared by an agent. */
	| { by: "sync" }
	/** The sync prepares it; a person signs off and submits. */
	| { by: "person"; reason: string }
	/** Nothing is prepared or submitted until the entry changes. */
	| { by: "nobody"; reason: string };

export function submission(entry: Entry): Submission {
	if (entry.contributing === "" || entry.agreement === "") {
		return {
			by: "nobody",
			reason: "the entry does not record the project's contribution policy",
		};
	}
	if (entry.automated === "" || entry.automated === "unknown") {
		return {
			by: "nobody",
			reason:
				"the project's stance on automated contributions is not known; ask the maintainers and record it",
		};
	}
	if (entry.automated === "forbidden") {
		return {
			by: "nobody",
			reason: "the project forbids automated or AI-assisted contributions",
		};
	}
	if (entry.agreement === "cla" && entry.claSigned !== "yes") {
		return {
			by: "nobody",
			reason:
				"the project requires a CLA that GordoLabs LLC has not signed (`cla-signed: yes`)",
		};
	}
	if (entry.agreement === "dco" && entry.botSignOff !== "yes") {
		return {
			by: "person",
			reason: "the project requires a DCO sign-off the bot account cannot give",
		};
	}
	return { by: "sync" };
}
