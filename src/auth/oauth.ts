import { google } from "googleapis";
import { OAuth2Client, Credentials } from "google-auth-library";
import {
  FileTokenStore,
  getDefaultTokenStoragePath,
  TokenStore,
} from "./token-store.js";

/**
 * YouTube API OAuth scopes mapped by operation category.
 */
export const YOUTUBE_SCOPES = {
  readonly: "https://www.googleapis.com/auth/youtube.readonly",
  manage: "https://www.googleapis.com/auth/youtube",
  upload: "https://www.googleapis.com/auth/youtube.upload",
  forceSsl: "https://www.googleapis.com/auth/youtube.force-ssl",
} as const;

/** All scopes needed for full YouTube API access. */
export const ALL_SCOPES = Object.values(YOUTUBE_SCOPES);

export interface OAuthConfig {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  tokenStoragePath?: string;
  tokenStore?: TokenStore;
}

/**
 * Manages Google OAuth 2.0 authentication for the YouTube Data API.
 *
 * Handles token storage, refresh, and provides an authenticated OAuth2Client.
 */
export class YouTubeAuth {
  private oauth2Client: OAuth2Client;
  private tokenStore: TokenStore;
  private saveQueue: Promise<void> = Promise.resolve();
  private tokenPersistenceError?: Error;

  constructor(private config: OAuthConfig) {
    this.oauth2Client = new google.auth.OAuth2(
      config.clientId,
      config.clientSecret,
      config.redirectUri,
    );
    this.tokenStore =
      config.tokenStore ??
      new FileTokenStore(config.tokenStoragePath ?? getDefaultTokenStoragePath());

    // Set up automatic token refresh
    this.oauth2Client.on("tokens", (tokens) => {
      this.saveTokens(tokens).catch((error: unknown) => {
        this.tokenPersistenceError =
          error instanceof Error ? error : new Error(String(error));
      });
    });
  }

  /**
   * Get the authenticated OAuth2 client.
   * Loads stored tokens if available and refreshes if expired.
   */
  async getClient(): Promise<OAuth2Client> {
    if (this.tokenPersistenceError) {
      throw new Error("The last OAuth token update could not be persisted.", {
        cause: this.tokenPersistenceError,
      });
    }
    const tokens = await this.loadTokens();
    if (!tokens) {
      throw new Error(
        "No stored credentials found. Run the authorization flow first. " +
          "Use getAuthUrl() to generate an authorization URL.",
      );
    }

    this.oauth2Client.setCredentials(tokens);

    // Check if token is expired or about to expire (5 min buffer)
    if (this.isTokenExpired(tokens)) {
      await this.refreshToken();
    }

    return this.oauth2Client;
  }

  /**
   * Generate an authorization URL for the user to visit.
   */
  getAuthUrl(scopes: string[] = ALL_SCOPES): string {
    return this.oauth2Client.generateAuthUrl({
      access_type: "offline",
      scope: scopes,
      prompt: "consent",
    });
  }

  /**
   * Exchange an authorization code for tokens and store them.
   */
  async exchangeCode(code: string): Promise<void> {
    const { tokens } = await this.oauth2Client.getToken(code);
    this.oauth2Client.setCredentials(tokens);
    await this.saveTokens(tokens);
  }

  /**
   * Check if the current token is expired or near expiry.
   */
  private isTokenExpired(tokens: Credentials): boolean {
    if (!tokens.expiry_date) return true;
    const bufferMs = 5 * 60 * 1000; // 5 minutes
    return Date.now() >= tokens.expiry_date - bufferMs;
  }

  /**
   * Refresh the access token using the stored refresh token.
   */
  private async refreshToken(): Promise<void> {
    try {
      const { credentials } = await this.oauth2Client.refreshAccessToken();
      this.oauth2Client.setCredentials(credentials);
      await this.saveTokens(credentials);
    } catch {
      throw new Error(
        "Failed to refresh access token. The refresh token may have been revoked. " +
          "Re-authorize using the authorization flow.",
      );
    }
  }

  /**
   * Save tokens to disk. Never logs token values.
   */
  private async saveTokens(tokens: Credentials): Promise<void> {
    const save = this.saveQueue.then(async () => {
      const existing = await this.tokenStore.load();
      await this.tokenStore.save({ ...existing, ...tokens });
      this.tokenPersistenceError = undefined;
    });
    this.saveQueue = save.catch(() => undefined);
    return save;
  }

  /**
   * Load tokens from disk. Returns null if no stored tokens.
   */
  private async loadTokens(): Promise<Credentials | null> {
    return this.tokenStore.load();
  }

  /**
   * Check if stored credentials exist.
   */
  async hasStoredCredentials(): Promise<boolean> {
    return this.tokenStore.exists();
  }

  /** Remove locally stored OAuth credentials. */
  async clearStoredCredentials(): Promise<void> {
    await this.tokenStore.clear();
  }
}

/**
 * Create a YouTubeAuth instance from environment variables.
 */
export function createAuthFromEnv(): YouTubeAuth {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  const redirectUri =
    process.env.GOOGLE_REDIRECT_URI || "http://localhost:3000/callback";
  const tokenStoragePath =
    process.env.TOKEN_STORAGE_PATH || getDefaultTokenStoragePath();

  if (!clientId || !clientSecret) {
    throw new Error(
      "GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET environment variables are required.",
    );
  }

  return new YouTubeAuth({
    clientId,
    clientSecret,
    redirectUri,
    tokenStoragePath,
  });
}
