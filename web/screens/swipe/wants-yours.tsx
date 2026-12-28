import type { DealtCard } from "../../contract.ts";
import { SwapIcon } from "../../ui/icons.tsx";
import { wantsYours } from "./words.ts";

export function WantsYours({
  card,
  className = "",
}: {
  card: Pick<DealtCard, "wantsYours">;
  className?: string;
}) {
  return card.wantsYours ? (
    <p
      className={`flex items-center gap-6 font-display text-note leading-normal font-bold text-trade ${className}`}
    >
      <SwapIcon className="text-[1rem]" />
      {wantsYours}
    </p>
  ) : null;
}
