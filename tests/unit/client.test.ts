import { jest } from "@jest/globals";
import {
  mapApiError,
  YouTubeApiError,
  YouTubeClient,
  QUOTA_COSTS,
  withRetry,
} from "../../src/client/youtube.js";
import { GaxiosError } from "gaxios";
import { TOOL_METADATA } from "../../src/tools/metadata.js";

function createGaxiosError(
  status: number,
  message: string,
  reason?: string,
  headers: Record<string, string> = {},
): GaxiosError {
  const response = {
    status,
    statusText: "",
    headers,
    config: { url: "" },
    data: {
      error: {
        message,
        errors: reason ? [{ reason }] : [],
      },
    },
    request: { responseURL: "" },
  };
  const error = new GaxiosError(message, { url: "" } as any, response as any);
  return error;
}

describe("mapApiError", () => {
  it("maps 400 to invalid parameters", () => {
    const error = createGaxiosError(400, "bad request");
    const mapped = mapApiError(error);
    expect(mapped).toBeInstanceOf(YouTubeApiError);
    expect(mapped.statusCode).toBe(400);
    expect(mapped.message).toContain("Invalid parameters");
  });

  it("maps 401 to auth required", () => {
    const error = createGaxiosError(401, "unauthorized");
    const mapped = mapApiError(error);
    expect(mapped.statusCode).toBe(401);
    expect(mapped.message).toContain("Authentication required");
  });

  it("maps 403 quota exceeded", () => {
    const error = createGaxiosError(403, "quota exceeded", "quotaExceeded");
    const mapped = mapApiError(error);
    expect(mapped.statusCode).toBe(403);
    expect(mapped.message).toContain("quota exceeded");
  });

  it("maps 403 insufficient permissions", () => {
    const error = createGaxiosError(403, "forbidden", "forbidden");
    const mapped = mapApiError(error);
    expect(mapped.statusCode).toBe(403);
    expect(mapped.message).toContain("Insufficient permissions");
  });

  it("maps 404 to not found", () => {
    const error = createGaxiosError(404, "not found");
    const mapped = mapApiError(error);
    expect(mapped.statusCode).toBe(404);
    expect(mapped.message).toContain("not found");
  });

  it("maps 409 to conflict", () => {
    const error = createGaxiosError(409, "duplicate");
    const mapped = mapApiError(error);
    expect(mapped.statusCode).toBe(409);
    expect(mapped.message).toContain("Conflict");
  });

  it("maps 500 to server error", () => {
    const error = createGaxiosError(500, "internal error");
    const mapped = mapApiError(error);
    expect(mapped.statusCode).toBe(500);
    expect(mapped.message).toContain("server error");
  });

  it("maps plain Error", () => {
    const mapped = mapApiError(new Error("some error"));
    expect(mapped.statusCode).toBe(500);
    expect(mapped.message).toBe("some error");
  });

  it("maps string error", () => {
    const mapped = mapApiError("string error");
    expect(mapped.statusCode).toBe(500);
    expect(mapped.message).toBe("string error");
  });
});

describe("QUOTA_COSTS", () => {
  it("has correct costs for standard operations", () => {
    expect(QUOTA_COSTS.list).toBe(1);
    expect(QUOTA_COSTS.insert).toBe(50);
    expect(QUOTA_COSTS.update).toBe(50);
    expect(QUOTA_COSTS.delete).toBe(50);
    expect(QUOTA_COSTS.search).toBe(100);
    expect(QUOTA_COSTS.videoUpload).toBe(1600);
  });
});

describe("withRetry", () => {
  const noWait = jest.fn<(ms: number) => Promise<void>>().mockResolvedValue();

  beforeEach(() => {
    noWait.mockClear();
  });

  it("returns result on first success", async () => {
    const fn = jest.fn<() => Promise<string>>().mockResolvedValue("success");
    const result = await withRetry(fn, { maxRetries: 3, sleep: noWait });
    expect(result).toBe("success");
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("throws non-retryable errors immediately", async () => {
    const error = createGaxiosError(400, "bad request");
    const fn = jest.fn<() => Promise<string>>().mockRejectedValue(error);
    await expect(
      withRetry(fn, { maxRetries: 3, sleep: noWait }),
    ).rejects.toThrow(YouTubeApiError);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("retries on 5xx errors", async () => {
    const error = createGaxiosError(500, "server error");
    const fn = jest.fn<() => Promise<string>>()
      .mockRejectedValueOnce(error)
      .mockResolvedValueOnce("success");
    const result = await withRetry(fn, {
      maxRetries: 3,
      random: () => 0.5,
      sleep: noWait,
    });
    expect(result).toBe("success");
    expect(fn).toHaveBeenCalledTimes(2);
    expect(noWait).toHaveBeenCalledWith(500);
  });

  it("retries 429 responses and honors Retry-After", async () => {
    const error = createGaxiosError(429, "rate limited", undefined, {
      "retry-after": "2",
    });
    const fn = jest.fn<() => Promise<string>>()
      .mockRejectedValueOnce(error)
      .mockResolvedValueOnce("success");

    await expect(withRetry(fn, { sleep: noWait })).resolves.toBe("success");
    expect(noWait).toHaveBeenCalledWith(2000);
  });

  it("does not retry before an excessive Retry-After delay", async () => {
    const error = createGaxiosError(429, "rate limited", undefined, {
      "retry-after": "120",
    });
    const fn = jest.fn<() => Promise<string>>().mockRejectedValue(error);

    await expect(
      withRetry(fn, { maxDelayMs: 30_000, sleep: noWait }),
    ).rejects.toThrow(YouTubeApiError);
    expect(fn).toHaveBeenCalledTimes(1);
    expect(noWait).not.toHaveBeenCalled();
  });

  it("gives up after max retries", async () => {
    const error = createGaxiosError(503, "unavailable");
    const fn = jest.fn<() => Promise<string>>().mockRejectedValue(error);
    await expect(
      withRetry(fn, { maxRetries: 1, sleep: noWait }),
    ).rejects.toThrow(YouTubeApiError);
    expect(fn).toHaveBeenCalledTimes(2); // initial + 1 retry
  });
});

describe("tool execution policy", () => {
  it("declares metadata for every exposed tool and never retries mutations", () => {
    expect(Object.keys(TOOL_METADATA)).toHaveLength(48);
    for (const metadata of Object.values(TOOL_METADATA)) {
      expect(metadata.quota).toBeGreaterThan(0);
      expect(metadata.scopes.length).toBeGreaterThan(0);
      expect(metadata.retry).toBe(metadata.effect === "read" ? "safe" : "never");
    }
  });

  it("does not replay a mutation after an ambiguous server failure", async () => {
    const client = new YouTubeClient("access-token");
    jest.spyOn(client, "getApi").mockResolvedValue({} as never);
    const operation = jest
      .fn<(api: never) => Promise<string>>()
      .mockRejectedValue(createGaxiosError(503, "uncertain outcome"));

    await expect(
      client.execute("youtube_videos_insert", operation as never),
    ).rejects.toThrow(YouTubeApiError);
    expect(operation).toHaveBeenCalledTimes(1);
  });
});
