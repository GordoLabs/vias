---
name: write-user-skill
description: Write an Agent Skill for the people who use an app, teaching their own AI assistant one persona's job in it (the steps, the vocabulary and the rules the tools cannot enforce). Use when an app gains a persona, when a persona has no skill, and when assistants do a job in the app badly although the tools work.
metadata:
  tiers: app, pack
  priority: P0
---

# Write a user skill

A user skill is for a person's assistant, not for a coding agent. It lives in the app's `user-skills/`, never in `skills/`, which holds the builder skills. Tools say what can be done. A user skill says how one kind of user gets their job done with them.

## Steps

1. Pick the persona from the app's `personas/`. One skill serves one persona's job. If the job has no persona, run `write-persona` first.
2. List the tools the job needs from the `commands` command of the app's CLI (each entry names its tool), or from `vias-agent generate contracts/openapi.yaml`. If a tool is missing, stop: that is `add-agent-surface`, and before it `add-entity` or `add-field`.
3. Create `user-skills/<name>/SKILL.md`. The name is a verb and an object in the persona's words (`report-issue`, `prioritize-backlog`), and matches the folder.

   ```markdown
   ---
   name: prioritize-backlog
   description: Help a product manager decide what the team works on first, and record the priorities they choose. Use when the person asks what to work on first, or to prioritize or rank the backlog.
   metadata:
     persona: PRODUCT-MANAGER
     tools: list_backlog, set_priority
   ---
   ```

   - `description` is one line with no `: ` inside it. It says what the skill does and the words a person would use to ask for it, because the assistant chooses a skill by its description.
   - `metadata.persona` is the persona's ID. `metadata.tools` lists every tool the text uses, and only tools that exist.
4. Write the body for an assistant that has never seen the app:
   - who it is acting as: the person, under their name;
   - the steps, in order, naming each tool in backticks;
   - what the app's values mean, and how to say a missing one to a person ("not prioritized yet", never "null");
   - where to stop and ask: anything that is the person's decision, and anything that cannot be undone;
   - what to do when a tool refuses;
   - a short "Never" list.

   Say once how to work without the MCP server: each tool is a command of the app's CLI with dashes for underscores.
5. Write in the rules the tools cannot enforce. If the spec says only a person decides something, the skill says the assistant recommends and the person decides. Give the tool that records such a decision to the one skill whose persona owns it.
6. Keep it short: under about 60 lines. An assistant reads the whole file every time it uses the skill.
7. Add the skill to `user-skills/README.md`, with the persona and what a person would say to start it.
8. Prove it with the app's golden test for user skills: every persona has a skill, and a skill names only tools that exist. If the app has no such test, add it with `write-spec` (see the issue tracker's ISSUES-R025).
9. Rebuild the app's CLI: it carries `user-skills/` inside it, so a person gets the new skill with the next release. Try it. Install the skills into an assistant's skills directory with `<program> skills --install <folder>`, connect the app's MCP server, and ask for the job in a person's words. Fix the description if the assistant does not pick the skill, and the body if it picks it and goes wrong.
10. Finish with `run-checks`.

## Never

- Put a user skill in `skills/`, or a builder skill in `user-skills/`.
- Name a tool that does not exist, or describe an argument differently from the contract.
- Tell an assistant to ask for, store or type a password, or to sign in for the person.
- Tell an assistant to decide what the spec says a person decides.
- Rely on a skill for a rule that must hold. Enforce it in the API or the database.
