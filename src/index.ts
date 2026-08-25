import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createServer } from "./server.js";
import { startHttpTransport } from "./transport/http.js";
import { parseRuntimeConfig } from "./config.js";
import { createAuthFromEnv } from "./auth/oauth.js";
import { runAuthCommand } from "./auth/cli.js";

async function main() {
  const args = process.argv.slice(2);
  if (args[0] === "auth") {
    process.exitCode = await runAuthCommand(
      createAuthFromEnv(),
      args.slice(1),
    );
    return;
  }

  const config = parseRuntimeConfig();
  const server = createServer(createAuthFromEnv(), {
    uploadPolicy: config.uploadRoot ? { root: config.uploadRoot } : undefined,
  });

  if (config.transport === "http") {
    const handle = await startHttpTransport(server, {
      port: config.port,
      host: config.host,
      authToken: config.httpAuthToken,
      requestTimeoutMs: config.requestTimeoutMs,
      maxBodyBytes: config.maxBodyBytes,
      maxConnections: config.maxConnections,
    });
    const shutdown = async () => {
      await handle.close();
    };
    process.once("SIGINT", shutdown);
    process.once("SIGTERM", shutdown);
  } else {
    const transport = new StdioServerTransport();
    await server.connect(transport);
    console.error("YouTube MCP server running on stdio");
  }
}

main().catch((error) => {
  console.error("Fatal error:", error);
  process.exit(1);
});
