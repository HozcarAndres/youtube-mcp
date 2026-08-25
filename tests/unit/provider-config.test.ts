import { requireDedicatedTestConfiguration } from "../helpers/provider-config.js";

describe("provider test configuration", () => {
  const credentials = {
    GOOGLE_CLIENT_ID: "test-client",
    GOOGLE_CLIENT_SECRET: "test-secret",
    TOKEN_STORAGE_PATH: "/dedicated/test/tokens",
  };

  it("fails closed when required credentials are missing", () => {
    expect(() => requireDedicatedTestConfiguration({})).toThrow(
      "GOOGLE_CLIENT_ID",
    );
  });

  it("requires explicit confirmation of a dedicated account", () => {
    expect(() => requireDedicatedTestConfiguration(credentials)).toThrow(
      "YOUTUBE_TEST_ACCOUNT_CONFIRMED=1",
    );
  });

  it("accepts a fully gated dedicated test configuration", () => {
    expect(() =>
      requireDedicatedTestConfiguration({
        ...credentials,
        YOUTUBE_TEST_ACCOUNT_CONFIRMED: "1",
      }),
    ).not.toThrow();
  });
});
