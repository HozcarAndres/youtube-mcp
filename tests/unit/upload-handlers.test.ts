import { jest } from "@jest/globals";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { registerCaptionTools } from "../../src/tools/captions.js";
import { registerChannelBannerTools } from "../../src/tools/channel-banners.js";
import { registerThumbnailTools } from "../../src/tools/thumbnails.js";
import { registerVideoTools } from "../../src/tools/videos.js";
import { registerWatermarkTools } from "../../src/tools/watermarks.js";

type ToolHandler = (args: Record<string, unknown>, extra: unknown) => Promise<unknown>;

function registerWithMockClient(
  register: (server: McpServer, client: any) => void,
  toolName: string,
): { handler: ToolHandler; execute: jest.Mock } {
  const execute = jest.fn();
  const server = new McpServer({ name: "test", version: "0.0.1" });
  register(server, { execute });
  const tool = (server as any)._registeredTools[toolName];
  return { handler: tool.handler as ToolHandler, execute };
}

describe("upload tool integration", () => {
  it.each([
    ["youtube_videos_insert", registerVideoTools, { filePath: "C:/tmp/video.mp4" }],
    ["youtube_captions_insert", registerCaptionTools, { filePath: "C:/tmp/captions.vtt" }],
    ["youtube_captions_update", registerCaptionTools, { id: "caption-id", filePath: "C:/tmp/captions.vtt" }],
    ["youtube_channel_banners_insert", registerChannelBannerTools, { filePath: "C:/tmp/banner.png" }],
    ["youtube_thumbnails_set", registerThumbnailTools, { videoId: "video-id", filePath: "C:/tmp/thumb.png" }],
    ["youtube_watermarks_set", registerWatermarkTools, { channelId: "channel-id", filePath: "C:/tmp/watermark.png" }],
  ])("%s fails closed without an upload policy", async (_name, register, args) => {
    const toolName = _name as string;
    const { handler, execute } = registerWithMockClient(register as any, toolName);

    await expect(handler(args as Record<string, unknown>, {})).rejects.toThrow(
      "uploadPolicy.root",
    );
    expect(execute).not.toHaveBeenCalled();
  });
});
