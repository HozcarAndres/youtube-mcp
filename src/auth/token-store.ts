import type { Credentials } from "google-auth-library";
import * as crypto from "node:crypto";
import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";

const NO_FOLLOW =
  (fs.constants as typeof fs.constants & { O_NOFOLLOW?: number }).O_NOFOLLOW ??
  0;

export interface TokenStore {
  load(): Promise<Credentials | null>;
  save(tokens: Credentials): Promise<void>;
  exists(): Promise<boolean>;
  clear(): Promise<void>;
}

export function getDefaultTokenStoragePath(
  env: NodeJS.ProcessEnv = process.env,
): string {
  if (process.platform === "win32") {
    const base = env.LOCALAPPDATA || path.join(os.homedir(), "AppData", "Local");
    return path.join(base, "youtube-mcp");
  }

  const base = env.XDG_CONFIG_HOME || path.join(os.homedir(), ".config");
  return path.join(base, "youtube-mcp");
}

function isMissing(error: unknown): boolean {
  return (error as NodeJS.ErrnoException)?.code === "ENOENT";
}

function validateCredentials(value: unknown): Credentials {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("Stored OAuth credentials are not a JSON object.");
  }

  const tokens = value as Credentials;
  if (
    typeof tokens.access_token !== "string" &&
    typeof tokens.refresh_token !== "string"
  ) {
    throw new Error("Stored OAuth credentials contain no usable token.");
  }
  return tokens;
}

/** File-backed token store with atomic writes and symlink protection. */
export class FileTokenStore implements TokenStore {
  readonly tokenPath: string;

  constructor(storagePath: string = getDefaultTokenStoragePath()) {
    this.tokenPath = path.resolve(storagePath, "tokens.json");
  }

  private async ensureDirectory(): Promise<void> {
    const directory = path.dirname(this.tokenPath);
    await fs.mkdir(directory, { recursive: true, mode: 0o700 });
    if (process.platform !== "win32") {
      await fs.chmod(directory, 0o700);
    }
    await this.assertSafeDirectory();
  }

  private async assertSafeDirectory(): Promise<boolean> {
    const directory = path.dirname(this.tokenPath);
    let stat: Awaited<ReturnType<typeof fs.lstat>>;
    try {
      stat = await fs.lstat(directory);
    } catch (error) {
      if (isMissing(error)) return false;
      throw error;
    }
    if (!stat.isDirectory() || stat.isSymbolicLink()) {
      throw new Error("OAuth token storage directory must be a real directory.");
    }
    if (process.platform !== "win32") {
      if ((stat.mode & 0o077) !== 0) {
        throw new Error(
          "OAuth token storage directory permissions are too broad; expected owner-only access (0700).",
        );
      }
      const currentUid = process.getuid?.();
      if (currentUid !== undefined && stat.uid !== currentUid) {
        throw new Error(
          "OAuth token storage directory must be owned by the current user.",
        );
      }
    }
    return true;
  }

  private async assertSafeTokenFile(): Promise<void> {
    try {
      const stat = await fs.lstat(this.tokenPath);
      if (!stat.isFile() || stat.isSymbolicLink()) {
        throw new Error("OAuth token file must be a regular file, not a link.");
      }
      if (process.platform !== "win32" && (stat.mode & 0o077) !== 0) {
        throw new Error(
          "OAuth token file permissions are too broad; expected owner-only access (0600).",
        );
      }
    } catch (error) {
      if (!isMissing(error)) throw error;
    }
  }

  async load(): Promise<Credentials | null> {
    let handle: Awaited<ReturnType<typeof fs.open>> | undefined;
    try {
      if (!(await this.assertSafeDirectory())) return null;
      await this.assertSafeTokenFile();
      handle = await fs.open(this.tokenPath, fs.constants.O_RDONLY | NO_FOLLOW);
      const stat = await handle.stat();
      if (!stat.isFile()) {
        throw new Error("OAuth token file must be a regular file, not a link.");
      }
      if (process.platform !== "win32" && (stat.mode & 0o077) !== 0) {
        throw new Error(
          "OAuth token file permissions are too broad; expected owner-only access (0600).",
        );
      }
      const data = await handle.readFile({ encoding: "utf8" });
      return validateCredentials(JSON.parse(data) as unknown);
    } catch (error) {
      if (isMissing(error)) return null;
      if (error instanceof SyntaxError) {
        throw new Error("Stored OAuth credentials are not valid JSON.", {
          cause: error,
        });
      }
      throw error;
    } finally {
      await handle?.close();
    }
  }

  async save(tokens: Credentials): Promise<void> {
    validateCredentials(tokens);
    await this.ensureDirectory();
    await this.assertSafeTokenFile();

    const temporaryPath = path.join(
      path.dirname(this.tokenPath),
      `.tokens-${crypto.randomUUID()}.tmp`,
    );
    try {
      await fs.writeFile(temporaryPath, JSON.stringify(tokens), {
        encoding: "utf8",
        flag: "wx",
        mode: 0o600,
      });
      await fs.rename(temporaryPath, this.tokenPath);
      if (process.platform !== "win32") {
        await fs.chmod(this.tokenPath, 0o600);
      }
    } finally {
      await fs.rm(temporaryPath, { force: true });
    }
  }

  async exists(): Promise<boolean> {
    try {
      if (!(await this.assertSafeDirectory())) return false;
      await this.assertSafeTokenFile();
      await fs.access(this.tokenPath);
      return true;
    } catch (error) {
      if (isMissing(error)) return false;
      throw error;
    }
  }

  async clear(): Promise<void> {
    if (!(await this.assertSafeDirectory())) return;
    await this.assertSafeTokenFile();
    await fs.rm(this.tokenPath, { force: true });
  }
}
