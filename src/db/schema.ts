import {
  pgTable,
  pgEnum,
  uuid,
  text,
  integer,
  numeric,
  timestamp,
  jsonb,
} from "drizzle-orm/pg-core";

export const aspectEnum = pgEnum("aspect", ["16:9", "9:16", "1:1"]);
export const pillarEnum = pgEnum("pillar", [
  "job_walkthrough",
  "client_result",
  "behind_the_scenes",
  "educational",
]);
export const platformEnum = pgEnum("platform", [
  "instagram",
  "facebook",
  "youtube",
  "threads",
  "pinterest",
  "linkedin",
  "tiktok",
]);
export const channelStatusEnum = pgEnum("channel_status", ["active", "needs_reauth"]);
export const scheduledPostStatusEnum = pgEnum("scheduled_post_status", [
  "pending",
  "publishing",
  "published",
  "failed",
  "cancelled",
]);

export const assets = pgTable("assets", {
  id: uuid("id").primaryKey().defaultRandom(),
  originalPath: text("original_path").notNull(),
  durationS: numeric("duration_s"),
  sourceWidth: integer("source_width"),
  sourceHeight: integer("source_height"),
  checksum: text("checksum").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const assetVariants = pgTable("asset_variants", {
  id: uuid("id").primaryKey().defaultRandom(),
  assetId: uuid("asset_id")
    .notNull()
    .references(() => assets.id),
  aspect: aspectEnum("aspect").notNull(),
  width: integer("width").notNull(),
  height: integer("height").notNull(),
  localPath: text("local_path").notNull(),
  r2Key: text("r2_key"),
  bytes: integer("bytes").notNull(),
  codec: text("codec").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const contentItems = pgTable("content_items", {
  id: uuid("id").primaryKey().defaultRandom(),
  title: text("title").notNull(),
  baseCopy: text("base_copy").notNull(),
  linkUrl: text("link_url"),
  cta: text("cta"),
  pillar: pillarEnum("pillar").notNull(),
  clientId: uuid("client_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const platformVariants = pgTable("platform_variants", {
  id: uuid("id").primaryKey().defaultRandom(),
  contentItemId: uuid("content_item_id")
    .notNull()
    .references(() => contentItems.id),
  platform: platformEnum("platform").notNull(),
  captionOverride: text("caption_override"),
  hashtags: text("hashtags"),
  assetVariantId: uuid("asset_variant_id")
    .notNull()
    .references(() => assetVariants.id),
  platformMeta: jsonb("platform_meta"),
});

export const channels = pgTable("channels", {
  id: uuid("id").primaryKey().defaultRandom(),
  platform: platformEnum("platform").notNull(),
  accountName: text("account_name").notNull(),
  externalAccountId: text("external_account_id").notNull(),
  accessToken: text("access_token").notNull(),
  refreshToken: text("refresh_token"),
  tokenExpiresAt: timestamp("token_expires_at", { withTimezone: true }),
  status: channelStatusEnum("status").notNull().default("active"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const scheduledPosts = pgTable("scheduled_posts", {
  id: uuid("id").primaryKey().defaultRandom(),
  contentItemId: uuid("content_item_id")
    .notNull()
    .references(() => contentItems.id),
  channelId: uuid("channel_id")
    .notNull()
    .references(() => channels.id),
  scheduledFor: timestamp("scheduled_for", { withTimezone: true }).notNull(),
  status: scheduledPostStatusEnum("status").notNull().default("pending"),
  externalPostId: text("external_post_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const publishAttempts = pgTable("publish_attempts", {
  id: uuid("id").primaryKey().defaultRandom(),
  scheduledPostId: uuid("scheduled_post_id")
    .notNull()
    .references(() => scheduledPosts.id),
  attemptNumber: integer("attempt_number").notNull(),
  requestSummary: text("request_summary"),
  responseBody: text("response_body"),
  error: text("error"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
