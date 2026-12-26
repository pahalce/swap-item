import type { ReactNode } from "react";
import type { Offer } from "../../contract.ts";
import { SwapIcon } from "../../ui/icons.tsx";
import { Thumbnail } from "../../ui/picture.tsx";
import type { Urgency } from "../../ui/picture.tsx";

export type Role = "receive" | "give";

export const travels = (role: Role, id: string) => ({
  viewTransitionName: `${role}-${id}`,
  viewTransitionClass: "item",
});

const tilts = { receive: "z-1 -rotate-4", give: "rotate-4" };

export function Tile({
  role,
  offer,
  moving,
  needed,
  className = "border-3 border-card rounded-tile shadow-photo",
  children,
}: {
  role: Role;
  offer: Offer;
  moving: boolean;
  needed?: Urgency;
  className?: string;
  children?: ReactNode;
}) {
  return (
    <span className={`relative block aspect-4/5 ${tilts[role]}`}>
      <span
        className={`block size-full overflow-hidden bg-well ${className}`}
        style={moving ? travels(role, offer.id) : undefined}
      >
        <Thumbnail item={offer[role]} needed={needed} />
      </span>
      {children}
    </span>
  );
}

export function Between({ live, className }: { live: boolean; className: string }) {
  return (
    <span
      aria-hidden="true"
      className={`z-2 grid place-items-center rounded-full ${live ? "bg-trade text-card" : "bg-card text-sub"} ${className}`}
    >
      <SwapIcon />
    </span>
  );
}
