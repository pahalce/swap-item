import { parse } from "valibot";
import { normalize, searchText, tags as itemTags } from "../src/modules/item/domain.ts";

export type StoredState = "listed" | "private" | "exchanged";

type StoredItem = {
  owner: string;
  tags: Array<string>;
  state?: StoredState;
  id?: string;
  title?: string | null;
  description?: string | null;
  photo?: string | null;
  video?: string | null;
  createdAt?: number;
};

export async function storeItem(
  db: Pick<D1Database, "prepare">,
  {
    owner,
    tags,
    state = "listed",
    id = crypto.randomUUID(),
    title = null,
    description = null,
    photo = null,
    video = null,
    createdAt = 0,
  }: StoredItem,
) {
  const shownInSearch = state === "listed" || state === "exchanged";
  const storedTags = parse(itemTags, normalize(tags));
  await db
    .prepare(
      `INSERT INTO items(id,owner,title,description,photo,video,tags,search_text,exchanged,created_at)
       VALUES (?,?,?,?,?,?,?,?,?,?)`,
    )
    .bind(
      id,
      owner,
      title,
      description,
      photo,
      video,
      JSON.stringify(storedTags),
      shownInSearch ? searchText(description, storedTags, title) : null,
      state === "exchanged" ? 1 : 0,
      createdAt,
    )
    .run();
  return id;
}

export async function storeProposal(
  db: Pick<D1Database, "prepare" | "batch">,
  {
    members,
    status = "pending",
  }: {
    members: Array<{ owner: string; give: string; receive: string }>;
    status?: "pending" | "accepted" | "declined" | "cancelled";
  },
) {
  const id = crypto.randomUUID();
  await db.batch([
    db.prepare("INSERT INTO proposals(id,status,created_at) VALUES (?,?,0)").bind(id, status),
    ...members.map(({ owner, give, receive }) =>
      db
        .prepare("INSERT INTO participants(proposal,owner,give,receive) VALUES (?,?,?,?)")
        .bind(id, owner, give, receive),
    ),
  ]);
  return id;
}
