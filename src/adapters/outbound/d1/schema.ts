import type { Draft } from "../../../modules/capture/domain.ts";
import type { Criteria, Tags } from "../../../modules/item/domain.ts";
import { decision, status } from "../../../modules/exchange/domain.ts";
import { index, integer, primaryKey, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const items = sqliteTable(
  "items",
  {
    id: text().primaryKey(),
    owner: text().notNull(),
    title: text(),
    description: text(),
    preference: text(),
    searchText: text("search_text"),
    photo: text(),
    video: text(),
    tags: text({ mode: "json" }).$type<Tags>().notNull(),
    criteria: text({ mode: "json" }).$type<Criteria>(),
    revision: integer().notNull().default(0),
    exchanged: integer({ mode: "boolean" }).notNull().default(false),
    createdAt: integer("created_at").notNull().default(0),
  },
  (table) => [index("items_owner").on(table.owner)],
);

export const proposals = sqliteTable("proposals", {
  id: text().primaryKey(),
  status: text({ enum: status.options }).notNull().default("pending"),
  createdAt: integer("created_at").notNull(),
});

export const participants = sqliteTable(
  "participants",
  {
    proposal: text()
      .notNull()
      .references(() => proposals.id),
    owner: text().notNull(),
    give: text()
      .notNull()
      .references(() => items.id),
    receive: text()
      .notNull()
      .references(() => items.id),
    // The sentence shown for proposals created before matched_tags existed.
    // Newer rows leave it empty and are explained from matched_tags or interest_id.
    reason: text().notNull(),
    matchedTags: text("matched_tags", { mode: "json" }).$type<Tags>(),
    interestId: text("interest_id"),
    decision: text({ enum: decision.options }),
  },
  (table) => [
    primaryKey({ columns: [table.proposal, table.owner] }),
    index("participant_owner").on(table.owner),
    index("participant_item").on(table.give),
  ],
);

export const invitations = sqliteTable("invitations", {
  digest: text().primaryKey(),
  owner: text().notNull(),
});

// One-time invitation links. Opening one issues the owner's connection keys.
export const onboardings = sqliteTable("onboardings", {
  digest: text().primaryKey(),
  owner: text().notNull(),
  expiresAt: integer("expires_at").notNull(),
});

export const searchProgress = sqliteTable("search_progress", {
  id: integer().primaryKey(),
  cursor: text().notNull(),
});

export const interests = sqliteTable(
  "interests",
  {
    id: text().notNull().unique(),
    give: text()
      .notNull()
      .references(() => items.id),
    target: text()
      .notNull()
      .references(() => items.id),
  },
  (table) => [
    primaryKey({ columns: [table.give, table.target] }),
    index("interests_target").on(table.target),
  ],
);

export const itemSessions = sqliteTable("item_sessions", {
  digest: text().primaryKey(),
  invitation: text()
    .notNull()
    .references(() => invitations.digest, { onDelete: "cascade" }),
  expiresAt: integer("expires_at").notNull(),
});

export const matchingReports = sqliteTable("matching_reports", {
  owner: text().primaryKey(),
  checkedAt: integer("checked_at").notNull(),
  searching: integer().notNull(),
  drafts: integer().notNull(),
  unanswered: integer().notNull(),
  waiting: integer().notNull(),
  exchanged: integer().notNull(),
});

export const captures = sqliteTable("captures", {
  digest: text().primaryKey(),
  invitation: text()
    .notNull()
    .references(() => invitations.digest, { onDelete: "cascade" }),
  // An empty object until the first review stores a draft.
  draft: text({ mode: "json" }).$type<Draft | Record<string, never>>().notNull(),
  expiresAt: integer("expires_at").notNull(),
});

// Keep the cleanup record even if revoking an invitation cascades to captures.
export const pendingVideos = sqliteTable("pending_videos", {
  capture: text().primaryKey(),
  id: text().notNull(),
  access: text().unique(),
  validUntil: integer("valid_until"),
  approval: text(),
  read: integer("read", { mode: "boolean" }).notNull().default(false),
});

export const googleIdentities = sqliteTable("google_identities", {
  subject: text().primaryKey(),
  owner: text().notNull().unique(),
});

export const webSessions = sqliteTable("web_sessions", {
  digest: text().primaryKey(),
  owner: text().notNull(),
  expires: integer().notNull(),
});

export const loginFlows = sqliteTable("login_flows", {
  digest: text().primaryKey(),
  state: text().notNull(),
  nonce: text().notNull(),
  verifier: text().notNull(),
  authorization: text(),
  linkSession: text("link_session"),
  expires: integer().notNull(),
});

export const clientConnections = sqliteTable(
  "client_connections",
  {
    owner: text().notNull(),
    client: text().notNull(),
    generation: text().notNull(),
  },
  (t) => [primaryKey({ columns: [t.owner, t.client] })],
);

export const redeemedCredentials = sqliteTable(
  "redeemed_credentials",
  {
    digest: text().primaryKey(),
    expires: integer().notNull(),
  },
  (t) => [index("redeemed_expiry").on(t.expires)],
);
