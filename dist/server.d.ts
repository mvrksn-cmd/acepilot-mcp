import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { AcePilotClient, type BuyerConfig } from "./client.js";
import { type PaidRoute } from "./generate.js";
import { PACKAGE_VERSION } from "./version.js";
export { PACKAGE_VERSION };
export type LoadedTools = {
    server: McpServer;
    routes: PaidRoute[];
    client: AcePilotClient;
};
export declare function createAcePilotServer(config?: BuyerConfig): Promise<LoadedTools>;
