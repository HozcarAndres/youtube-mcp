import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { YouTubeClient } from "../client/youtube.js";
import { openUploadFile, type UploadPolicy } from "../security/upload-file.js";

/**
 * Register Watermark MCP tools on the server.
 */
export function registerWatermarkTools(
  server: McpServer,
  client: YouTubeClient,
  uploadPolicy?: UploadPolicy,
): void {
  server.tool(
    "youtube_watermarks_set",
    "Set a channel watermark (branding image overlay on videos). Quota: 50 units.",
    {
      channelId: z.string().describe("Channel ID to set watermark for"),
      filePath: z.string().describe("Absolute path to watermark image file"),
      timingType: z
        .enum(["offsetFromStart", "offsetFromEnd"])
        .default("offsetFromEnd")
        .describe("When the watermark appears"),
      offsetMs: z
        .number()
        .default(0)
        .describe("Offset in milliseconds from timing type"),
      durationMs: z
        .number()
        .optional()
        .describe("Duration to show watermark in milliseconds"),
    },
    async (args) => {
      const fileStream = await openUploadFile(
        args.filePath,
        uploadPolicy,
        "image",
      );

      await client.execute("youtube_watermarks_set", (api) =>
        api.watermarks.set({
          channelId: args.channelId,
          requestBody: {
            timing: {
              type: args.timingType,
              offsetMs: String(args.offsetMs),
              durationMs: args.durationMs
                ? String(args.durationMs)
                : undefined,
            },
          },
          media: {
            mimeType: "image/png",
            body: fileStream.stream,
          },
        }),
      );

      return {
        content: [
          {
            type: "text" as const,
            text: `Watermark set for channel ${args.channelId} successfully.`,
          },
        ],
      };
    },
  );

  server.tool(
    "youtube_watermarks_unset",
    "Remove the channel watermark. Quota: 50 units.",
    {
      channelId: z.string().describe("Channel ID to remove watermark from"),
    },
    async (args) => {
      await client.execute("youtube_watermarks_unset", (api) =>
        api.watermarks.unset({
          channelId: args.channelId,
        }),
      );

      return {
        content: [
          {
            type: "text" as const,
            text: `Watermark removed from channel ${args.channelId} successfully.`,
          },
        ],
      };
    },
  );
}
