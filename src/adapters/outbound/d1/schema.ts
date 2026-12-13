import type { Listing } from "../../../modules/item/domain.ts";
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
    tags: text({ mode: "json" }).$type<Listing["tags"]>().notNull(),
    criteria: text({ mode: "json" }).$type<Listing["criteria"]>(),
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
    reason: text().notNull(),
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
  draft: text({ mode: "json" }).notNull(),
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
