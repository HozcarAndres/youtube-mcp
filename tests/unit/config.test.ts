import { parseRuntimeConfig } from "../../src/config.js";
import path from "node:path";

const TOKEN = "0123456789abcdef0123456789abcdef";

describe("runtime configuration", () => {
  it("defaults to stdio and loopback", () => {
    const config = parseRuntimeConfig([], {});
    expect(config).toMatchObject({
      transport: "stdio",
      host: "127.0.0.1",
      port: 3000,
    });
    expect(config.uploadRoot).toBeUndefined();
  });

  it("accepts an explicit absolute upload root", () => {
    const root = path.resolve("test-uploads");
    expect(parseRuntimeConfig(["--upload-root", root], {}).uploadRoot).toBe(root);
  });

  it("rejects a relative upload root", () => {
    expect(() =>
      parseRuntimeConfig(["--upload-root", "relative/uploads"], {}),
    ).toThrow("upload root must be an absolute path");
  });

  it("lets CLI values override environment values", () => {
    const config = parseRuntimeConfig(
      ["--transport", "http", "--port", "4000", "--host", "localhost"],
      {
        TRANSPORT: "stdio",
        HTTP_PORT: "3000",
        MCP_HTTP_BEARER_TOKEN: TOKEN,
      },
    );
    expect(config).toMatchObject({ transport: "http", port: 4000, host: "localhost" });
  });

  it("rejects invalid values and unknown options", () => {
    expect(() => parseRuntimeConfig(["--port", "NaN"], {})).toThrow(
      "Invalid runtime configuration",
    );
    expect(() => parseRuntimeConfig(["--unknown", "value"], {})).toThrow(
      "Unknown option",
    );
  });

  it("requires a sufficiently strong token for every HTTP bind", () => {
    expect(() =>
      parseRuntimeConfig([], {
        TRANSPORT: "http",
        HTTP_HOST: "127.0.0.1",
      }),
    ).toThrow("MCP_HTTP_BEARER_TOKEN");

    expect(() =>
      parseRuntimeConfig([], {
        TRANSPORT: "http",
        HTTP_HOST: "0.0.0.0",
      }),
    ).toThrow("MCP_HTTP_BEARER_TOKEN");

    expect(
      parseRuntimeConfig([], {
        TRANSPORT: "http",
        HTTP_HOST: "0.0.0.0",
        MCP_HTTP_BEARER_TOKEN: TOKEN,
      }).httpAuthToken,
    ).toBe(TOKEN);
  });
});
