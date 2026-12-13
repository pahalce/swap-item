import { index, integer, primaryKey, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const items = sqliteTable(
  "items",
  {
    id: text().primaryKey(),
    owner: text().notNull(),
    description: text(),
    photo: text(),
    tags: text({ mode: "json" }).$type<Array<string>>().notNull(),
    criteria: text({ mode: "json" }).$type<Array<Array<string>>>(),
    revision: integer().notNull().default(0),
    exchanged: integer({ mode: "boolean" }).notNull().default(false),
  },
  (table) => [index("items_owner").on(table.owner)],
);

export const proposals = sqliteTable("proposals", {
  id: text().primaryKey(),
  status: text({ enum: ["pending", "accepted", "declined", "cancelled"] })
    .notNull()
    .default("pending"),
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
    decision: text({ enum: ["approve", "decline"] }),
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
