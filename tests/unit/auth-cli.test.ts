import { jest } from "@jest/globals";
import { runAuthCommand, AuthCliIo } from "../../src/auth/cli.js";
import { YouTubeAuth } from "../../src/auth/oauth.js";

function createHarness() {
  const auth = {
    getAuthUrl: jest.fn(() => "https://accounts.example/authorize"),
    exchangeCode: jest.fn<(code: string) => Promise<void>>().mockResolvedValue(),
    hasStoredCredentials: jest.fn<() => Promise<boolean>>().mockResolvedValue(true),
    clearStoredCredentials: jest.fn<() => Promise<void>>().mockResolvedValue(),
  } as unknown as YouTubeAuth;
  const output: string[] = [];
  const errors: string[] = [];
  const io: AuthCliIo = {
    writeOut: (message) => output.push(message),
    writeError: (message) => errors.push(message),
    readCode: jest.fn<() => Promise<string>>().mockResolvedValue("secret-code\n"),
  };
  return { auth, io, output, errors };
}

describe("OAuth CLI", () => {
  it("prints an authorization URL", async () => {
    const harness = createHarness();
    await expect(runAuthCommand(harness.auth, ["url"], harness.io)).resolves.toBe(0);
    expect(harness.output).toEqual(["https://accounts.example/authorize"]);
  });

  it("reads exchange codes from protected input instead of argv", async () => {
    const harness = createHarness();
    await expect(
      runAuthCommand(harness.auth, ["exchange"], harness.io),
    ).resolves.toBe(0);
    expect(harness.auth.exchangeCode).toHaveBeenCalledWith("secret-code");
    expect(harness.output.join(" ")).not.toContain("secret-code");
  });

  it("rejects codes supplied as process arguments", async () => {
    const harness = createHarness();
    await expect(
      runAuthCommand(harness.auth, ["exchange", "secret-code"], harness.io),
    ).resolves.toBe(2);
    expect(harness.auth.exchangeCode).not.toHaveBeenCalled();
    expect(harness.errors.join(" ")).not.toContain("secret-code");
  });

  it("reports credential presence without revealing credentials", async () => {
    const harness = createHarness();
    await expect(
      runAuthCommand(harness.auth, ["status"], harness.io),
    ).resolves.toBe(0);
    expect(harness.output).toEqual(["OAuth credentials are stored."]);
  });
});
