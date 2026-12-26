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
    reasonBeforeMatchedTags: text("reason").notNull(),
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

export const matchingReports = sqliteTable("matching_reports", {
  owner: text().primaryKey(),
  checkedAt: integer("checked_at").notNull(),
  searching: integer().notNull(),
  drafts: integer().notNull(),
  unanswered: integer().notNull(),
  waiting: integer().notNull(),
  exchanged: integer().notNull(),
});

type NotReviewedYet = Record<string, never>;
export const itemCaptures = sqliteTable("item_captures", {
  digest: text().primaryKey(),
  owner: text().notNull(),
  draft: text({ mode: "json" }).$type<Draft | NotReviewedYet>().notNull(),
  expiresAt: integer("expires_at").notNull(),
});

export const pendingVideos = sqliteTable("pending_videos", {
  capture: text().primaryKey(),
  id: text().notNull(),
  access: text().unique(),
  validUntil: integer("valid_until"),
  approval: text(),
  read: integer("read", { mode: "boolean" }).notNull().default(false),
});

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

export const logins = sqliteTable("logins", {
  state: text().primaryKey(),
  nonce: text().notNull(),
  verifier: text().notNull(),
  returnTo: text("return_to").notNull(),
  expiresAt: integer("expires_at").notNull(),
});

export const oauthRecords = sqliteTable(
  "oauth_records",
  {
    key: text().primaryKey(),
    value: text().notNull(),
    metadata: text({ mode: "json" }),
    expiresAt: integer("expires_at"),
  },
  (table) => [index("oauth_records_expiry").on(table.expiresAt)],
);
