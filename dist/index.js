#!/usr/bin/env node
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createAcePilotServer, PACKAGE_VERSION } from "./server.js";
async function main() {
    const { server, routes } = await createAcePilotServer();
    const transport = new StdioServerTransport();
    await server.connect(transport);
    console.error(`acepilot-mcp ${PACKAGE_VERSION}: ${routes.length} paid tools plus catalogue and health on stdio`);
}
main().catch((err) => {
    const message = err instanceof Error ? err.message : String(err);
    console.error(`acepilot-mcp failed to start: ${message}`);
    process.exit(1);
});
