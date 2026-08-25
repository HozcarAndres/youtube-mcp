export type OAuthScope = "readonly" | "manage" | "upload" | "forceSsl";
export type ToolEffect = "read" | "mutation";
export type RetryPolicy = "safe" | "never";

export interface ToolMetadata {
  readonly quota: number;
  readonly scopes: readonly OAuthScope[];
  readonly effect: ToolEffect;
  readonly retry: RetryPolicy;
}

const read = (quota: number, scopes: readonly OAuthScope[] = ["readonly"]): ToolMetadata => ({
  quota,
  scopes,
  effect: "read",
  retry: "safe",
});

const mutation = (quota: number, scopes: readonly OAuthScope[]): ToolMetadata => ({
  quota,
  scopes,
  effect: "mutation",
  retry: "never",
});

/**
 * Security and quota contract for every exposed MCP tool.
 *
 * Mutations deliberately never retry: a timed-out YouTube request may have
 * succeeded remotely, so replaying it could duplicate or overwrite data.
 */
export const TOOL_METADATA = {
  youtube_activities_list: read(1),
  youtube_channel_banners_insert: mutation(50, ["manage"]),
  youtube_channel_sections_list: read(1),
  youtube_channel_sections_insert: mutation(50, ["manage"]),
  youtube_channel_sections_update: mutation(50, ["manage"]),
  youtube_channel_sections_delete: mutation(50, ["manage"]),
  youtube_captions_list: read(50, ["forceSsl"]),
  youtube_captions_insert: mutation(400, ["forceSsl"]),
  youtube_captions_update: mutation(450, ["forceSsl"]),
  youtube_captions_download: read(200, ["forceSsl"]),
  youtube_captions_delete: mutation(50, ["forceSsl"]),
  youtube_comment_threads_list: read(1),
  youtube_comment_threads_insert: mutation(50, ["forceSsl"]),
  youtube_channels_list: read(1),
  youtube_channels_update: mutation(50, ["manage"]),
  youtube_comments_list: read(1),
  youtube_comments_insert: mutation(50, ["forceSsl"]),
  youtube_comments_update: mutation(50, ["forceSsl"]),
  youtube_comments_delete: mutation(50, ["forceSsl"]),
  youtube_comments_moderate: mutation(50, ["forceSsl"]),
  youtube_i18n_languages_list: read(1),
  youtube_i18n_regions_list: read(1),
  youtube_members_list: read(1),
  youtube_memberships_levels_list: read(1),
  youtube_playlist_items_list: read(1),
  youtube_playlist_items_insert: mutation(50, ["manage"]),
  youtube_playlist_items_update: mutation(50, ["manage"]),
  youtube_playlist_items_delete: mutation(50, ["manage"]),
  youtube_playlists_list: read(1),
  youtube_playlists_insert: mutation(50, ["manage"]),
  youtube_playlists_update: mutation(50, ["manage"]),
  youtube_playlists_delete: mutation(50, ["manage"]),
  youtube_search: read(100),
  youtube_subscriptions_list: read(1),
  youtube_subscriptions_insert: mutation(50, ["manage"]),
  youtube_subscriptions_delete: mutation(50, ["manage"]),
  youtube_thumbnails_set: mutation(50, ["upload"]),
  youtube_video_abuse_report_reasons_list: read(1),
  youtube_videos_report_abuse: mutation(50, ["forceSsl"]),
  youtube_video_categories_list: read(1),
  youtube_videos_list: read(1),
  youtube_videos_insert: mutation(1600, ["upload"]),
  youtube_videos_update: mutation(50, ["manage"]),
  youtube_videos_delete: mutation(50, ["manage"]),
  youtube_videos_rate: mutation(50, ["forceSsl"]),
  youtube_videos_get_rating: read(1, ["forceSsl"]),
  youtube_watermarks_set: mutation(50, ["manage"]),
  youtube_watermarks_unset: mutation(50, ["manage"]),
} as const satisfies Record<string, ToolMetadata>;

export type ToolName = keyof typeof TOOL_METADATA;

export function getToolMetadata(toolName: ToolName): ToolMetadata {
  return TOOL_METADATA[toolName];
}
