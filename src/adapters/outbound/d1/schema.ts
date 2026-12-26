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

// Items a user swiped away. They stay out of that user's decks only.
export const passes = sqliteTable(
  "passes",
  {
    owner: text().notNull(),
    target: text()
      .notNull()
      .references(() => items.id),
    createdAt: integer("created_at").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.owner, table.target] }),
    index("passes_target").on(table.target),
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

// Recordings an owner's AI asked for. `captures` above held those of a key and is no longer used.
export const itemCaptures = sqliteTable("item_captures", {
  digest: text().primaryKey(),
  owner: text().notNull(),
  // An empty object until the first review stores a draft.
  draft: text({ mode: "json" }).$type<Draft | Record<string, never>>().notNull(),
  expiresAt: integer("expires_at").notNull(),
});

// Keep the cleanup record until the file is deleted, even if the capture is gone.
export const pendingVideos = sqliteTable("pending_videos", {
  capture: text().primaryKey(),
  id: text().notNull(),
  access: text().unique(),
  validUntil: integer("valid_until"),
  approval: text(),
  read: integer("read", { mode: "boolean" }).notNull().default(false),
});

// People who signed in with Google. `owner` is the id their items and proposals carry.
export const accounts = sqliteTable("accounts", {
  subject: text().primaryKey(),
  owner: text().notNull().unique(),
  email: text(),
  createdAt: integer("created_at").notNull(),
});

export const accountSessions = sqliteTable("account_sessions", {
  digest: text().primaryKey(),
  owner: text()
    .notNull()
    .references(() => accounts.owner, { onDelete: "cascade" }),
  expiresAt: integer("expires_at").notNull(),
});

// Sign-ins waiting for the answer from Google.
export const logins = sqliteTable("logins", {
  state: text().primaryKey(),
  nonce: text().notNull(),
  verifier: text().notNull(),
  returnTo: text("return_to").notNull(),
  expiresAt: integer("expires_at").notNull(),
});

// What the OAuth library stores: registered apps, grants, tokens and consents in progress.
export const oauthRecords = sqliteTable(
  "oauth_records",
  {
    key: text().primaryKey(),
    value: text().notNull(),
    metadata: text({ mode: "json" }),
    // Null for a record that does not expire.
    expiresAt: integer("expires_at"),
  },
  (table) => [index("oauth_records_expiry").on(table.expiresAt)],
);
