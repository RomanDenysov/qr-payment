#!/usr/bin/env node

import { createRequire } from "node:module";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { registerTools } from "./tools.js";

// package.json sits one level up from both src/ and dist/.
const { version } = createRequire(import.meta.url)("../package.json") as {
  version: string;
};

const server = new McpServer({
  name: "qr-platby",
  version,
});

registerTools(server);

const transport = new StdioServerTransport();

try {
  await server.connect(transport);
} catch (error) {
  console.error(
    "Failed to start MCP server:",
    error instanceof Error ? error.message : error
  );
  process.exit(1);
}
