import {
  pgTable,
  text,
  integer,
  real,
  boolean,
  timestamp,
  jsonb,
  bigint,
  index,
} from "drizzle-orm/pg-core";

/**
 * Listings mirrored from the source API (bi-kip-tong) plus local-only fields
 * (survey state, survey photos). `id` is the source record id.
 */
export const listings = pgTable("listings", {
  id: text("id").primaryKey(),
  title: text("title"),
  description: text("description"),

  // location
  provinceCode: text("province_code"),
  districtCode: text("district_code"),
  wardCode: text("ward_code"),
  provinceName: text("province_name"),
  districtName: text("district_name"),
  wardName: text("ward_name"),
  street: text("street"),
  houseNumber: text("house_number"),
  addressExtra: text("address_extra"),

  // price
  priceValue: real("price_value"), // as shown (e.g. 3.9)
  priceUnit: integer("price_unit"),
  priceAbsolute: real("price_absolute"), // normalized (triệu)

  // specs
  area: real("area"),
  front: real("front"), // chiều ngang (số, để lọc/sắp xếp)
  frontLabel: text("front_label"), // chiều ngang hiển thị (vd "120/155")
  lengthM: real("length_m"), // chiều dài (tách từ tiêu đề)
  floor: integer("floor"),
  room: integer("room"),
  toilet: integer("toilet"),
  structure: text("structure"), // kết cấu (text summary)
  segment: integer("segment"),
  type: integer("type"),
  attribute: jsonb("attribute").$type<string[]>(),

  // media
  avatar: text("avatar"),
  imagesAlbum: text("images_album"),
  images: jsonb("images").$type<string[]>(),

  // source meta
  zoneGroup: text("zone_group"),
  saleType: text("sale_type"),
  transferStatus: integer("transfer_status"),
  level: integer("level"),
  sourceCreated: bigint("source_created", { mode: "number" }),
  sourceModified: bigint("source_modified", { mode: "number" }),
  sourcePublished: bigint("source_published", { mode: "number" }),
  raw: jsonb("raw"),

  // local-only
  surveyed: boolean("surveyed").notNull().default(false),
  surveyNote: text("survey_note"),
  surveyPhotos: jsonb("survey_photos").$type<string[]>().default([]),
  surveyedAt: timestamp("surveyed_at"),

  syncedAt: timestamp("synced_at").notNull().defaultNow(),
});

export type Listing = typeof listings.$inferSelect;
export type NewListing = typeof listings.$inferInsert;

/**
 * Per-user survey of a listing. Each (listingId, userId) is one person's survey
 * of that house, independent of other members.
 */
export const surveys = pgTable(
  "surveys",
  {
    id: text("id").primaryKey(), // `${listingId}:${userId}`
    listingId: text("listing_id").notNull(),
    userId: text("user_id").notNull(),
    username: text("username"),
    fullName: text("full_name"),
    surveyed: boolean("surveyed").notNull().default(false),
    note: text("note"),
    photos: jsonb("photos").$type<string[]>().default([]),
    surveyedAt: timestamp("surveyed_at"),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => ({
    byListing: index("surveys_listing_idx").on(t.listingId),
    byUser: index("surveys_user_idx").on(t.userId),
  })
);

export type Survey = typeof surveys.$inferSelect;
export type NewSurvey = typeof surveys.$inferInsert;

/**
 * A user's connection to a social platform (currently Facebook). One row per
 * (userId, provider). `pages` holds the Facebook Pages the user manages, each
 * with its own page access token used to publish.
 */
export const socialAccounts = pgTable("social_accounts", {
  id: text("id").primaryKey(), // `${provider}:${userId}`
  userId: text("user_id").notNull(),
  provider: text("provider").notNull(), // "facebook"
  externalId: text("external_id"), // fb user id
  name: text("name"),
  userAccessToken: text("user_access_token"),
  refreshToken: text("refresh_token"), // Zalo OA: used to renew the short-lived access_token
  pages: jsonb("pages").$type<{ id: string; name: string; accessToken: string; category?: string }[]>().default([]),
  expiresAt: bigint("expires_at", { mode: "number" }), // unix seconds when access_token expires
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export type SocialAccount = typeof socialAccounts.$inferSelect;

/**
 * Per-user session revocation marker. `revokeBefore` is a unix-seconds cutoff:
 * any app session token issued (iat) before it is treated as logged out. The
 * "Đăng xuất khỏi mọi thiết bị" button sets this to "now", invalidating every
 * existing session everywhere without touching the signing secret.
 */
export const authEpochs = pgTable("auth_epochs", {
  userId: text("user_id").primaryKey(),
  revokeBefore: bigint("revoke_before", { mode: "number" }).notNull(), // unix seconds
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export type AuthEpoch = typeof authEpochs.$inferSelect;

/**
 * Latest source (tuan123) token per account, kept server-side so a fresh login
 * from a brand-new device can free the source's single-device lock on the
 * user's behalf (call /auth/logout with this token, then retry) — the user
 * doesn't need to know which old device still holds the slot.
 */
export const sourceSessions = pgTable("source_sessions", {
  username: text("username").primaryKey(),
  userId: text("user_id"),
  token: text("token").notNull(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export type SourceSession = typeof sourceSessions.$inferSelect;

/**
 * Per-user "posted" marker for a listing. Created/updated whenever a member
 * posts a listing (Fanpage auto-post, or one of the manual-post buttons), so
 * the dashboard can show which houses they've already posted.
 */
export const posts = pgTable(
  "posts",
  {
    id: text("id").primaryKey(), // `${listingId}:${userId}`
    listingId: text("listing_id").notNull(),
    userId: text("user_id").notNull(),
    username: text("username"),
    fullName: text("full_name"),
    channels: jsonb("channels").$type<string[]>().default([]), // e.g. ["fanpage","group","zalo"]
    count: integer("count").notNull().default(0),
    firstPostedAt: timestamp("first_posted_at").notNull().defaultNow(),
    lastPostedAt: timestamp("last_posted_at").notNull().defaultNow(),
  },
  (t) => ({
    byListing: index("posts_listing_idx").on(t.listingId),
    byUser: index("posts_user_idx").on(t.userId),
  })
);

export type Post = typeof posts.$inferSelect;
