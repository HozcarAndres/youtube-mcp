const REQUIRED_PROVIDER_ENV = [
  "GOOGLE_CLIENT_ID",
  "GOOGLE_CLIENT_SECRET",
  "TOKEN_STORAGE_PATH",
] as const;

export function requireDedicatedTestConfiguration(
  env: NodeJS.ProcessEnv,
): void {
  const missing = REQUIRED_PROVIDER_ENV.filter((name) => !env[name]);
  if (missing.length > 0) {
    throw new Error(
      `Missing provider-test environment variables: ${missing.join(", ")}`,
    );
  }
  if (env.YOUTUBE_TEST_ACCOUNT_CONFIRMED !== "1") {
    throw new Error(
      "Set YOUTUBE_TEST_ACCOUNT_CONFIRMED=1 only after verifying TOKEN_STORAGE_PATH belongs to a dedicated test account.",
    );
  }
}
