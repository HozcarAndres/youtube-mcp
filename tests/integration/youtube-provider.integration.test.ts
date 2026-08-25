/**
 * Opt-in smoke test against the real YouTube Data API.
 *
 * This test is read-only and consumes approximately one quota unit. It is
 * skipped unless both gates below are enabled. Never point TOKEN_STORAGE_PATH
 * at production credentials.
 */
import { google } from "googleapis";
import { createAuthFromEnv } from "../../src/auth/oauth.js";
import { requireDedicatedTestConfiguration } from "../helpers/provider-config.js";

const enabled = process.env.YOUTUBE_INTEGRATION_TESTS === "1";
const describeProvider = enabled ? describe : describe.skip;

describeProvider("YouTube provider smoke test", () => {
  it("authenticates and performs a read-only channels.list request", async () => {
    requireDedicatedTestConfiguration(process.env);
    const auth = createAuthFromEnv();
    const api = google.youtube({ version: "v3", auth: await auth.getClient() });

    const response = await api.channels.list({
      part: ["id"],
      mine: true,
      maxResults: 1,
    });

    expect(response.status).toBe(200);
    expect(Array.isArray(response.data.items)).toBe(true);
  }, 30_000);
});
