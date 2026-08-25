import { z } from "zod";
import path from "node:path";

const LOOPBACK_HOSTS = new Set(["127.0.0.1", "::1", "localhost"]);

export function isLoopbackHost(host: string): boolean {
  return LOOPBACK_HOSTS.has(host.trim().toLowerCase());
}

const runtimeConfigSchema = z
  .object({
    transport: z.enum(["stdio", "http"]),
    port: z.coerce.number().int().min(1).max(65535),
    host: z.string().trim().min(1),
    httpAuthToken: z.string().min(32).optional(),
    requestTimeoutMs: z.coerce.number().int().min(1_000).max(300_000),
    maxBodyBytes: z.coerce.number().int().min(1_024).max(10 * 1024 * 1024),
    maxConnections: z.coerce.number().int().min(1).max(10_000),
    uploadRoot: z
      .string()
      .trim()
      .min(1)
      .refine((value) => path.isAbsolute(value), {
        message: "upload root must be an absolute path",
      })
      .optional(),
  })
  .superRefine((config, context) => {
    if (
      config.transport === "http" &&
      !isLoopbackHost(config.host) &&
      !config.httpAuthToken
    ) {
      context.addIssue({
        code: "custom",
        path: ["httpAuthToken"],
        message:
          "MCP_HTTP_BEARER_TOKEN is required when HTTP_HOST is not a loopback host",
      });
    }
  });

export type RuntimeConfig = z.infer<typeof runtimeConfigSchema>;

const FLAG_TO_FIELD = {
  "--transport": "transport",
  "--port": "port",
  "--host": "host",
  "--http-request-timeout-ms": "requestTimeoutMs",
  "--http-max-body-bytes": "maxBodyBytes",
  "--http-max-connections": "maxConnections",
  "--upload-root": "uploadRoot",
} as const;

type CliField = (typeof FLAG_TO_FIELD)[keyof typeof FLAG_TO_FIELD];

export function parseRuntimeConfig(
  argv: string[] = process.argv.slice(2),
  env: NodeJS.ProcessEnv = process.env,
): RuntimeConfig {
  const cli: Partial<Record<CliField, string>> = {};
  for (let index = 0; index < argv.length; index += 2) {
    const flag = argv[index];
    const value = argv[index + 1];
    const field = FLAG_TO_FIELD[flag as keyof typeof FLAG_TO_FIELD];
    if (!field) {
      throw new Error(`Unknown option: ${flag}`);
    }
    if (value === undefined || value.startsWith("--")) {
      throw new Error(`Missing value for option: ${flag}`);
    }
    cli[field] = value;
  }

  const result = runtimeConfigSchema.safeParse({
    transport: cli.transport ?? env.TRANSPORT ?? "stdio",
    port: cli.port ?? env.HTTP_PORT ?? 3000,
    host: cli.host ?? env.HTTP_HOST ?? "127.0.0.1",
    httpAuthToken: env.MCP_HTTP_BEARER_TOKEN || undefined,
    requestTimeoutMs:
      cli.requestTimeoutMs ?? env.HTTP_REQUEST_TIMEOUT_MS ?? 30_000,
    maxBodyBytes: cli.maxBodyBytes ?? env.HTTP_MAX_BODY_BYTES ?? 1024 * 1024,
    maxConnections:
      cli.maxConnections ?? env.HTTP_MAX_CONNECTIONS ?? 100,
    uploadRoot: (cli.uploadRoot ?? env.YOUTUBE_UPLOAD_ROOT) || undefined,
  });

  if (!result.success) {
    const details = result.error.issues
      .map((issue) => `${issue.path.join(".") || "config"}: ${issue.message}`)
      .join("; ");
    throw new Error(`Invalid runtime configuration: ${details}`);
  }
  return result.data;
}
