import { InventoryView } from "./InventoryView.tsx";
import type { InventoryState } from "./InventoryView.tsx";
import { useInventory, useReport } from "./query.ts";

export function InventoryPage() {
  const inventory = useInventory();
  const items = inventory.data?.ok ? inventory.data.value : undefined;
  // Nothing to report on until there is at least one item.
  const report = useReport(items !== undefined && items.length > 0);

  let state: InventoryState = { status: "loading" };
  if (inventory.isError) {
    state = { status: "failed", retry: () => void inventory.refetch() };
  } else if (items) {
    state = {
      status: "ready",
      items,
      report: report.data?.ok ? report.data.value : undefined,
    };
  }

  return (
    <>
      <title>自分の商品 | swap-item</title>
      <InventoryView state={state} />
    </>
  );
}
