import { parseRuntimeConfig } from "../../src/config.js";

const TOKEN = "0123456789abcdef0123456789abcdef";

describe("runtime configuration", () => {
  it("defaults to stdio and loopback", () => {
    expect(parseRuntimeConfig([], {})).toMatchObject({
      transport: "stdio",
      host: "127.0.0.1",
      port: 3000,
    });
  });

  it("lets CLI values override environment values", () => {
    const config = parseRuntimeConfig(
      ["--transport", "http", "--port", "4000", "--host", "localhost"],
      { TRANSPORT: "stdio", HTTP_PORT: "3000" },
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

  it("requires a sufficiently strong token for a remote bind", () => {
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
