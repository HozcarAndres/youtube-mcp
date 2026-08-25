import { YouTubeAuth, YOUTUBE_SCOPES, ALL_SCOPES } from "../../src/auth/oauth.js";
import { FileTokenStore, TokenStore } from "../../src/auth/token-store.js";
import type { Credentials } from "google-auth-library";
import * as fs from "node:fs/promises";
import * as path from "node:path";
import * as os from "node:os";

describe("YouTubeAuth", () => {
  let auth: YouTubeAuth;
  let tmpDir: string;

  beforeEach(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "youtube-mcp-test-"));
    auth = new YouTubeAuth({
      clientId: "test-client-id",
      clientSecret: "test-client-secret",
      redirectUri: "http://localhost:3000/callback",
      tokenStoragePath: tmpDir,
    });
  });

  afterEach(async () => {
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  describe("constructor", () => {
    it("creates an auth instance with config", () => {
      expect(auth).toBeDefined();
    });
  });

  describe("getAuthUrl", () => {
    it("generates an authorization URL with all scopes", () => {
      const url = auth.getAuthUrl();
      expect(url).toContain("accounts.google.com");
      expect(url).toContain("access_type=offline");
      for (const scope of ALL_SCOPES) {
        expect(url).toContain(encodeURIComponent(scope));
      }
    });

    it("generates URL with specific scopes", () => {
      const url = auth.getAuthUrl([YOUTUBE_SCOPES.readonly]);
      expect(url).toContain(encodeURIComponent(YOUTUBE_SCOPES.readonly));
    });
  });

  describe("hasStoredCredentials", () => {
    it("returns false when no tokens stored", async () => {
      const result = await auth.hasStoredCredentials();
      expect(result).toBe(false);
    });

    it("returns true when tokens exist", async () => {
      const tokenPath = path.join(tmpDir, "tokens.json");
      await fs.writeFile(tokenPath, JSON.stringify({ access_token: "test" }), {
        mode: 0o600,
      });
      const result = await auth.hasStoredCredentials();
      expect(result).toBe(true);
    });
  });

  describe("getClient", () => {
    it("throws when no stored credentials", async () => {
      await expect(auth.getClient()).rejects.toThrow("No stored credentials found");
    });

    it("returns client when valid tokens exist", async () => {
      const tokenPath = path.join(tmpDir, "tokens.json");
      const tokens = {
        access_token: "test-access-token",
        refresh_token: "test-refresh-token",
        expiry_date: Date.now() + 3600 * 1000, // 1 hour from now
      };
      await fs.writeFile(tokenPath, JSON.stringify(tokens), { mode: 0o600 });

      const client = await auth.getClient();
      expect(client).toBeDefined();
    });
  });

  describe("YOUTUBE_SCOPES", () => {
    it("has all required scope categories", () => {
      expect(YOUTUBE_SCOPES.readonly).toContain("youtube.readonly");
      expect(YOUTUBE_SCOPES.manage).toContain("/youtube");
      expect(YOUTUBE_SCOPES.upload).toContain("youtube.upload");
      expect(YOUTUBE_SCOPES.forceSsl).toContain("youtube.force-ssl");
    });
  });
});

class MemoryTokenStore implements TokenStore {
  constructor(public tokens: Credentials | null = null) {}
  async load(): Promise<Credentials | null> {
    return this.tokens;
  }
  async save(tokens: Credentials): Promise<void> {
    this.tokens = tokens;
  }
  async exists(): Promise<boolean> {
    return this.tokens !== null;
  }
  async clear(): Promise<void> {
    this.tokens = null;
  }
}

describe("OAuth token storage", () => {
  let tmpDir: string;

  beforeEach(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "youtube-mcp-store-"));
  });

  afterEach(async () => {
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it("writes and loads credentials through the file store", async () => {
    const store = new FileTokenStore(tmpDir);
    await store.save({ access_token: "access", refresh_token: "refresh" });

    await expect(store.load()).resolves.toMatchObject({
      access_token: "access",
      refresh_token: "refresh",
    });
  });

  it("reports malformed credential files instead of treating them as missing", async () => {
    const tokenPath = path.join(tmpDir, "tokens.json");
    await fs.writeFile(tokenPath, "not-json", { mode: 0o600 });
    const store = new FileTokenStore(tmpDir);

    await expect(store.load()).rejects.toThrow("not valid JSON");
  });

  it("rejects a token directory writable by other principals", async () => {
    if (process.platform === "win32") return;
    const tokenPath = path.join(tmpDir, "tokens.json");
    await fs.writeFile(tokenPath, JSON.stringify({ access_token: "test" }), {
      mode: 0o600,
    });
    await fs.chmod(tmpDir, 0o777);

    await expect(new FileTokenStore(tmpDir).load()).rejects.toThrow(
      "directory permissions are too broad",
    );
  });

  it("preserves the refresh token when Google emits a partial update", async () => {
    const store = new MemoryTokenStore({ refresh_token: "keep-me" });
    const managedAuth = new YouTubeAuth({
      clientId: "test-client-id",
      clientSecret: "test-client-secret",
      redirectUri: "http://localhost:3000/callback",
      tokenStore: store,
    });

    await (managedAuth as unknown as {
      saveTokens(tokens: Credentials): Promise<void>;
    }).saveTokens({ access_token: "new-access" });

    expect(store.tokens).toMatchObject({
      access_token: "new-access",
      refresh_token: "keep-me",
    });
  });

  it("rejects a token path redirected through a symlink", async () => {
    if (process.platform === "win32") return;
    const target = path.join(tmpDir, "target.json");
    const tokenPath = path.join(tmpDir, "tokens.json");
    await fs.writeFile(target, JSON.stringify({ access_token: "stolen" }), {
      mode: 0o600,
    });
    await fs.symlink(target, tokenPath);

    await expect(new FileTokenStore(tmpDir).load()).rejects.toThrow(
      "regular file",
    );
  });
});
