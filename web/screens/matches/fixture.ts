import type { Offer } from "../../contract.ts";

export const item = (id: string, title: string, photo: string | null = null): Offer["receive"] => ({
  id,
  title,
  description: `${title}です。動作を確認しました。`,
  photo,
  video: null,
  tags: ["雑貨", "美品"],
});
export const book: Offer["give"] = item("book", "小説の文庫本セット", "/seed/binoculars.jpg");
const kettle = item("kettle", "ステンレスケトル", "/seed/kettle.jpg");

export const offer = (id: string, changes: Partial<Offer> = {}): Offer => ({
  id,
  status: "pending",
  decision: null,
  size: 2,
  approvals: 0,
  give: book,
  receive: kettle,
  ...changes,
});
