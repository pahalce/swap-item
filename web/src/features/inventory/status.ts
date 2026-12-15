import type { ItemStatus, OwnItem } from "@/domain/item.ts";
import type { BadgeTone } from "@/shared/ui/Badge.tsx";

const badges: Record<ItemStatus, { label: string; tone: BadgeTone }> = {
  draft: { label: "条件未設定", tone: "pending" },
  private: { label: "探索対象 · 検索非公開", tone: "neutral" },
  listed: { label: "探索対象 · 検索公開中", tone: "live" },
  exchanged: { label: "交換済み", tone: "neutral" },
};

export function statusBadge(status: ItemStatus) {
  return badges[status];
}

// The conditions the search uses: any one alternative is enough, and an alternative
// may ask for several tags at once. A draft has none yet.
export function wantedAlternatives(item: OwnItem): ReadonlyArray<ReadonlyArray<string>> {
  return item.status === "draft" ? [] : (item.criteria ?? []);
}
