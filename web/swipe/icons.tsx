import type { ReactNode } from "react";

const icon = (children: ReactNode) =>
  function Icon() {
    return (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.25"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        {children}
      </svg>
    );
  };

export const SwapIcon = icon(<path d="M4 8.5h15.5l-4-4M20 15.5H4.5l4 4" />);
export const PassIcon = icon(<path d="M6.5 6.5l11 11M17.5 6.5l-11 11" />);
export const UndoIcon = icon(<path d="M8.5 5.5 4.5 9.5l4 4M5 9.5h9a5 5 0 0 1 0 10h-3" />);
export const DetailIcon = icon(<path d="M5 7h14M5 12h14M5 17h8" />);
export const ChevronIcon = icon(<path d="m7 10 5 5 5-5" />);
export const CheckIcon = icon(<path d="m5 13 4.5 4.5L19 7" />);
