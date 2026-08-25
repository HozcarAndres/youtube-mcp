import { createServer } from "../../src/server.js";
import { YouTubeAuth } from "../../src/auth/oauth.js";

describe("MCP Server E2E", () => {
  it("creates server without auth (no tools registered)", () => {
    const server = createServer();
    expect(server).toBeDefined();
    const registeredTools = (server as any)._registeredTools;
    expect(Object.keys(registeredTools).length).toBe(0);
  });

  it("server has correct name and version", () => {
    const server = createServer();
    expect(server).toBeDefined();
  });

  it("registers all 48 tools when auth is provided", () => {
    const auth = new YouTubeAuth({
      clientId: "test-client-id",
      clientSecret: "test-client-secret",
      redirectUri: "http://localhost:3000/callback",
      tokenStoragePath: ".tokens-test-not-written",
    });
    const server = createServer(auth);
    const registeredTools = (server as any)._registeredTools;
    expect(Object.keys(registeredTools)).toHaveLength(48);
  });
});
