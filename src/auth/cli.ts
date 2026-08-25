import * as readline from "node:readline/promises";
import { stdin, stderr, stdout } from "node:process";
import { YouTubeAuth } from "./oauth.js";

export interface AuthCliIo {
  writeOut(message: string): void;
  writeError(message: string): void;
  readCode(): Promise<string>;
}

export function createProcessAuthCliIo(): AuthCliIo {
  return {
    writeOut: (message) => stdout.write(`${message}\n`),
    writeError: (message) => stderr.write(`${message}\n`),
    readCode: async () => {
      const prompt = readline.createInterface({ input: stdin, output: stderr });
      try {
        return await prompt.question("Authorization code: ");
      } finally {
        prompt.close();
      }
    },
  };
}

function usage(): string {
  return [
    "Usage: youtube-mcp auth <url|exchange|status|clear>",
    "  url       Print the Google authorization URL.",
    "  exchange  Read an authorization code interactively or from stdin.",
    "  status    Report whether local credentials exist.",
    "  clear     Remove local credentials (does not revoke them at Google).",
  ].join("\n");
}

/** Execute a local OAuth management command without exposing secret values. */
export async function runAuthCommand(
  auth: YouTubeAuth,
  args: readonly string[],
  io: AuthCliIo = createProcessAuthCliIo(),
): Promise<number> {
  const command = args[0];
  if (args.length > 1) {
    io.writeError(
      "OAuth codes are never accepted as command-line arguments. Use `auth exchange` and enter the code when prompted.",
    );
    return 2;
  }

  switch (command) {
    case "url":
      io.writeOut(auth.getAuthUrl());
      return 0;
    case "exchange": {
      const code = (await io.readCode()).trim();
      if (!code) {
        io.writeError("Authorization code cannot be empty.");
        return 2;
      }
      await auth.exchangeCode(code);
      io.writeOut("OAuth credentials stored successfully.");
      return 0;
    }
    case "status":
      io.writeOut(
        (await auth.hasStoredCredentials())
          ? "OAuth credentials are stored."
          : "No OAuth credentials are stored.",
      );
      return 0;
    case "clear":
      await auth.clearStoredCredentials();
      io.writeOut("Local OAuth credentials removed.");
      return 0;
    default:
      io.writeError(usage());
      return 2;
  }
}
