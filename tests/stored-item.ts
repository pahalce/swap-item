export type StoredState = "listed" | "private" | "draft" | "exchanged";

type StoredItem = {
  owner: string;
  tags: Array<string>;
  state?: StoredState;
  id?: string;
  title?: string | null;
  description?: string | null;
  photo?: string | null;
  video?: string | null;
  wants?: string;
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
    wants = "本",
    createdAt = 0,
  }: StoredItem,
) {
  const shownInSearch = state === "listed" || state === "exchanged";
  await db
    .prepare(
      `INSERT INTO items(id,owner,title,description,photo,video,tags,criteria,search_text,exchanged,created_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
    )
    .bind(
      id,
      owner,
      title,
      description,
      photo,
      video,
      JSON.stringify(tags),
      state === "draft" ? null : JSON.stringify([[wants]]),
      shownInSearch ? [title, description, ...tags].filter(Boolean).join(" ") : null,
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
        .prepare(
          "INSERT INTO participants(proposal,owner,give,receive,reason,matched_tags) VALUES (?,?,?,?,'','[\"本\"]')",
        )
        .bind(id, owner, give, receive),
    ),
  ]);
  return id;
}
