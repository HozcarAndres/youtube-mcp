import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { YouTubeClient } from "../client/youtube.js";
import { openUploadFile, type UploadPolicy } from "../security/upload-file.js";

/**
 * Register Channel Banner MCP tools on the server.
 */
export function registerChannelBannerTools(
  server: McpServer,
  client: YouTubeClient,
  uploadPolicy?: UploadPolicy,
): void {
  server.tool(
    "youtube_channel_banners_insert",
    "Upload a channel banner image. Returns a URL to use with channels.update. Quota: 50 units.",
    {
      filePath: z.string().describe("Absolute path to banner image file"),
    },
    async (args) => {
      const fileStream = await openUploadFile(
        args.filePath,
        uploadPolicy,
        "image",
      );

      const result = await client.execute("youtube_channel_banners_insert", (api) =>
        api.channelBanners.insert({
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
            text: JSON.stringify(result.data, null, 2),
          },
        ],
      };
    },
  );
}
