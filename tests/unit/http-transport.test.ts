import { jest } from "@jest/globals";
import { request } from "node:http";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import {
  HttpTransportHandle,
  startHttpTransport,
} from "../../src/transport/http.js";

const TOKEN = "0123456789abcdef0123456789abcdef";

function fakeServer(): McpServer {
  return {
    connect: jest.fn(async () => undefined),
  } as unknown as McpServer;
}

function send(
  port: number,
  method: string,
  path: string,
  options: { token?: string; body?: string; omitContentLength?: boolean } = {},
): Promise<{ status: number; body: string; headers: Record<string, unknown> }> {
  return new Promise((resolve, reject) => {
    const req = request(
      {
        host: "127.0.0.1",
        port,
        method,
        path,
        headers: {
          ...(options.token
            ? { Authorization: `Bearer ${options.token}` }
            : {}),
          ...(options.body && !options.omitContentLength
            ? {
                "Content-Type": "application/json",
                "Content-Length": Buffer.byteLength(options.body),
              }
            : {}),
        },
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (chunk) => chunks.push(Buffer.from(chunk)));
        res.on("end", () =>
          resolve({
            status: res.statusCode ?? 0,
            body: Buffer.concat(chunks).toString("utf8"),
            headers: res.headers,
          }),
        );
      },
    );
    req.on("error", reject);
    if (options.body) req.write(options.body);
    req.end();
  });
}

describe("HTTP transport security contract", () => {
  let handle: HttpTransportHandle | undefined;

  afterEach(async () => {
    await handle?.close();
    handle = undefined;
  });

  it("refuses every HTTP bind without a Bearer token", async () => {
    await expect(
      startHttpTransport(fakeServer(), { host: "127.0.0.1", port: 0 }),
    ).rejects.toThrow("Bearer token");
    await expect(
      startHttpTransport(fakeServer(), { host: "0.0.0.0", port: 0 }),
    ).rejects.toThrow("Bearer token");
    await expect(
      startHttpTransport(fakeServer(), {
        host: "127.0.0.1",
        port: 0,
        authToken: "too-short",
      }),
    ).rejects.toThrow("at least 32 characters");
  });

  it("serves health without exposing MCP", async () => {
    handle = await startHttpTransport(fakeServer(), {
      host: "127.0.0.1",
      port: 0,
      authToken: TOKEN,
    });
    const response = await send(handle.port, "GET", "/health");
    expect(response.status).toBe(200);
    expect(JSON.parse(response.body)).toEqual({ status: "ok" });
  });

  it("requires the configured Bearer token for MCP", async () => {
    handle = await startHttpTransport(fakeServer(), {
      host: "127.0.0.1",
      port: 0,
      authToken: TOKEN,
    });
    const missing = await send(handle.port, "POST", "/mcp", {
      body: "{}",
    });
    const incorrect = await send(handle.port, "POST", "/mcp", {
      token: `${TOKEN}x`,
      body: "{}",
    });
    expect(missing.status).toBe(401);
    expect(incorrect.status).toBe(401);
    expect(missing.headers["www-authenticate"]).toBe("Bearer");
  });

  it("rejects unsupported methods before the SDK", async () => {
    handle = await startHttpTransport(fakeServer(), {
      host: "127.0.0.1",
      port: 0,
      authToken: TOKEN,
    });
    const response = await send(handle.port, "PUT", "/mcp", { token: TOKEN });
    expect(response.status).toBe(405);
    expect(response.headers.allow).toBe("GET, POST, DELETE");
  });

  it("rejects malformed or oversized JSON", async () => {
    handle = await startHttpTransport(fakeServer(), {
      host: "127.0.0.1",
      port: 0,
      authToken: TOKEN,
      maxBodyBytes: 1024,
    });
    const malformed = await send(handle.port, "POST", "/mcp", {
      token: TOKEN,
      body: "not-json",
    });
    const oversized = await send(handle.port, "POST", "/mcp", {
      token: TOKEN,
      body: JSON.stringify({ value: "x".repeat(2048) }),
    });
    const chunkedOversized = await send(handle.port, "POST", "/mcp", {
      token: TOKEN,
      body: JSON.stringify({ value: "x".repeat(2048) }),
      omitContentLength: true,
    });
    expect(malformed.status).toBe(400);
    expect(oversized.status).toBe(413);
    expect(chunkedOversized.status).toBe(413);
  });
});
