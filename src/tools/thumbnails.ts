import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { YouTubeClient } from "../client/youtube.js";
import { openUploadFile, type UploadPolicy } from "../security/upload-file.js";

/**
 * Register Thumbnail MCP tools on the server.
 */
export function registerThumbnailTools(
  server: McpServer,
  client: YouTubeClient,
  uploadPolicy?: UploadPolicy,
): void {
  server.tool(
    "youtube_thumbnails_set",
    "Set a custom thumbnail for a YouTube video. Quota: 50 units.",
    {
      videoId: z.string().describe("Video ID to set thumbnail for"),
      filePath: z.string().describe("Absolute path to thumbnail image file"),
    },
    async (args) => {
      const fileStream = await openUploadFile(
        args.filePath,
        uploadPolicy,
        "image",
      );

      const result = await client.execute("youtube_thumbnails_set", (api) =>
        api.thumbnails.set({
          videoId: args.videoId,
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
