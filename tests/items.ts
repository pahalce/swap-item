import { parse } from "valibot";
import { itemId, tags } from "../src/modules/item/domain.ts";
import { ownerId } from "../src/modules/shared/domain.ts";

export const privateItem = (id: string, owner: string) => ({
  id: parse(itemId, id),
  owner: parse(ownerId, owner),
  title: null,
  description: "本",
  preference: null,
  photo: "https://example.org/item.jpg",
  video: null,
  tags: parse(tags, ["本"]),
  status: "private" as const,
  createdAt: 0,
});
