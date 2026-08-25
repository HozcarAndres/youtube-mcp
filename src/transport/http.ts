import {
  createServer as createHttpServer,
  IncomingMessage,
  ServerResponse,
} from "node:http";
import { randomUUID, timingSafeEqual } from "node:crypto";
import { AddressInfo } from "node:net";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { isLoopbackHost } from "../config.js";

export interface HttpTransportOptions {
  port: number;
  host: string;
  authToken?: string;
  requestTimeoutMs?: number;
  maxBodyBytes?: number;
  maxConnections?: number;
}

export interface HttpTransportHandle {
  host: string;
  port: number;
  close(): Promise<void>;
}

class HttpRequestError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

function sendJson(
  res: ServerResponse,
  status: number,
  body: Record<string, unknown>,
  headers: Record<string, string> = {},
): void {
  res.writeHead(status, {
    "Content-Type": "application/json",
    "Cache-Control": "no-store",
    ...headers,
  });
  res.end(JSON.stringify(body));
}

function hasValidBearer(req: IncomingMessage, expectedToken: string): boolean {
  const match = /^Bearer\s+(.+)$/i.exec(req.headers.authorization ?? "");
  if (!match) return false;
  const provided = Buffer.from(match[1], "utf8");
  const expected = Buffer.from(expectedToken, "utf8");
  return provided.length === expected.length && timingSafeEqual(provided, expected);
}

async function readJsonBody(
  req: IncomingMessage,
  maxBodyBytes: number,
): Promise<unknown> {
  const declaredLength = Number(req.headers["content-length"] ?? 0);
  if (Number.isFinite(declaredLength) && declaredLength > maxBodyBytes) {
    req.resume();
    throw new HttpRequestError(413, "Request body too large");
  }

  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += buffer.length;
    if (size > maxBodyBytes) {
      req.resume();
      throw new HttpRequestError(413, "Request body too large");
    }
    chunks.push(buffer);
  }

  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new HttpRequestError(400, "Request body must be valid JSON");
  }
}

/**
 * Start the MCP server with Streamable HTTP transport.
 * Creates a per-session transport on each initialization request.
 */
export async function startHttpTransport(
  server: McpServer,
  options: HttpTransportOptions,
): Promise<HttpTransportHandle> {
  if (options.authToken && options.authToken.length < 32) {
    throw new Error("HTTP Bearer tokens must contain at least 32 characters");
  }
  if (!isLoopbackHost(options.host) && !options.authToken) {
    throw new Error(
      "An HTTP Bearer token is required when binding to a non-loopback host",
    );
  }

  const requestTimeoutMs = options.requestTimeoutMs ?? 30_000;
  const maxBodyBytes = options.maxBodyBytes ?? 1024 * 1024;
  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: () => randomUUID(),
  });

  const httpServer = createHttpServer(
    (req: IncomingMessage, res: ServerResponse) => {
      const handleRequest = async () => {
        const pathname = new URL(req.url ?? "/", "http://localhost").pathname;
        if (pathname === "/health") {
          if (req.method !== "GET") {
            sendJson(res, 405, { error: "Method not allowed" }, { Allow: "GET" });
            return;
          }
          sendJson(res, 200, { status: "ok" });
          return;
        }

        if (pathname !== "/mcp" && pathname !== "/mcp/") {
          sendJson(res, 404, { error: "Not found" });
          return;
        }

        if (options.authToken && !hasValidBearer(req, options.authToken)) {
          sendJson(
            res,
            401,
            { error: "Unauthorized" },
            { "WWW-Authenticate": "Bearer" },
          );
          return;
        }

        if (!req.method || !["GET", "POST", "DELETE"].includes(req.method)) {
          sendJson(res, 405, { error: "Method not allowed" }, {
            Allow: "GET, POST, DELETE",
          });
          return;
        }

        const parsedBody =
          req.method === "POST" ? await readJsonBody(req, maxBodyBytes) : undefined;
        await transport.handleRequest(req, res, parsedBody);
      };

      void handleRequest().catch((error: unknown) => {
        const status = error instanceof HttpRequestError ? error.status : 500;
        const message =
          error instanceof HttpRequestError ? error.message : "Internal server error";
        if (!res.headersSent) {
          sendJson(res, status, { error: message }, { Connection: "close" });
        } else {
          res.destroy();
        }
      });
    },
  );
  httpServer.requestTimeout = requestTimeoutMs;
  httpServer.headersTimeout = requestTimeoutMs;
  httpServer.maxConnections = options.maxConnections ?? 100;

  await server.connect(transport);

  await new Promise<void>((resolve, reject) => {
    httpServer.listen(options.port, options.host, () => {
      resolve();
    });

    httpServer.on("error", reject);
  });

  const address = httpServer.address() as AddressInfo;
  console.error(
    `YouTube MCP server running on http://${options.host}:${address.port}/mcp`,
  );

  return {
    host: options.host,
    port: address.port,
    close: async () => {
      await new Promise<void>((resolve, reject) => {
        httpServer.close((error) => (error ? reject(error) : resolve()));
      });
      await transport.close();
    },
  };
}
