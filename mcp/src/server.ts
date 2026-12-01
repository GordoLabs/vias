#!/usr/bin/env node
// The platform's MCP server. Usage: node mcp/src/server.ts [--root <dir>]
import { resolve } from "node:path";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
	CallToolRequestSchema,
	ListToolsRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import { isDir } from "../../checks/src/repo.ts";
import { callTool, TOOLS } from "./internal/tools.ts";

const INSTRUCTIONS =
	"Answers questions about one repository of the platform stack, for a person or agent building on it: what each module must do (list_modules, get_spec, get_requirement), which decisions are in force (list_decisions, get_decision), who requirements are for (list_personas), how to do a job (list_skills, get_skill), and whether the repository passes its checks (run_checks). Every answer is read from the files when asked.";

/** A server that answers for the repository at `root`. Connect it to any MCP transport. */
export function createServer(root: string): Server {
	const server = new Server(
		{ name: "vias-platform", version: "0.0.0" },
		{ capabilities: { tools: {} }, instructions: INSTRUCTIONS },
	);
	server.setRequestHandler(ListToolsRequestSchema, async () => ({
		tools: TOOLS.map(({ name, description, inputSchema, annotations }) => ({
			name,
			description,
			inputSchema,
			annotations,
		})),
	}));
	server.setRequestHandler(CallToolRequestSchema, (request) =>
		callTool(root, request.params.name, request.params.arguments),
	);
	return server;
}

if (import.meta.main) {
	const argv = process.argv.slice(2);
	const usage =
		argv.length !== 0 && !(argv.length === 2 && argv[0] === "--root");
	const root = resolve(argv[1] ?? process.cwd());
	if (usage || !isDir(root)) {
		// stdout carries the protocol, so anything for a person goes to stderr.
		console.error(
			usage
				? "usage: node mcp/src/server.ts [--root <dir>]"
				: `not a directory: ${root}`,
		);
		process.exit(2);
	}
	await createServer(root).connect(new StdioServerTransport());
}
