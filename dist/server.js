import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { AcePilotClient, loadBuyerConfig } from "./client.js";
import { inputSchemaFor, paidRoutesFrom, toolDescription } from "./generate.js";
import { PACKAGE_VERSION } from "./version.js";
export { PACKAGE_VERSION };
import { catalogueMetadata, healthMetadata } from "./metadata.js";
const FREE_CATALOGUE_DESCRIPTION = "AcePilot catalogue metadata: product prices, paths, payTo, network and the pool universe. Metadata only, no answers. Price: free. Data, not advice.";
const FREE_HEALTH_DESCRIPTION = "AcePilot freshness flag (ok or stale). Metadata only, no answers. Price: free. Data, not advice.";
async function loadDiscovery(client) {
    const [catalogue, openapi] = await Promise.all([
        client.getJson("/catalogue.json"),
        client.getJson("/openapi.json"),
    ]);
    if (catalogue.status !== 200 || catalogue.body == null) {
        throw new Error(`Failed to load /catalogue.json (HTTP ${catalogue.status})`);
    }
    if (openapi.status !== 200 || openapi.body == null) {
        throw new Error(`Failed to load /openapi.json (HTTP ${openapi.status})`);
    }
    return { catalogue: catalogue.body, openapi: openapi.body };
}
function asText(payload) {
    return {
        content: [{ type: "text", text: JSON.stringify(payload, null, 2) }],
    };
}
export async function createAcePilotServer(config = loadBuyerConfig()) {
    const client = new AcePilotClient(config);
    const { catalogue, openapi } = await loadDiscovery(client);
    const routes = paidRoutesFrom(catalogue, openapi);
    const server = new McpServer({
        name: "acepilot-mcp",
        version: PACKAGE_VERSION,
    });
    server.registerTool("catalogue", {
        title: "AcePilot catalogue",
        description: FREE_CATALOGUE_DESCRIPTION,
        annotations: { readOnlyHint: true, openWorldHint: true },
    }, async () => {
        const { status, body } = await client.getJson("/catalogue.json");
        if (status !== 200) {
            return asText({ status, error: "CATALOGUE_UNAVAILABLE", body });
        }
        return asText(catalogueMetadata(body));
    });
    server.registerTool("health", {
        title: "AcePilot health",
        description: FREE_HEALTH_DESCRIPTION,
        annotations: { readOnlyHint: true, openWorldHint: true },
    }, async () => {
        const { status, body } = await client.getJson("/health");
        return asText({ http_status: status, ...healthMetadata(body) });
    });
    for (const route of routes) {
        const schema = inputSchemaFor(route.queryParams);
        server.registerTool(route.name, {
            title: `AcePilot ${route.name}`,
            description: toolDescription(route),
            inputSchema: schema,
            annotations: { readOnlyHint: true, openWorldHint: true },
        }, async (args) => {
            try {
                const query = (args ?? {});
                const result = await client.call(route.path, query);
                return asText(result);
            }
            catch (err) {
                const message = err instanceof Error ? err.message : String(err);
                return asText({ error: "TOOL_ERROR", detail: message, charged: false });
            }
        });
    }
    return { server, routes, client };
}
