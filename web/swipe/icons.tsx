import type { ReactNode } from "react";

const icon = (children: ReactNode) =>
  function Icon() {
    return (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        {children}
      </svg>
    );
  };

export const SwapIcon = icon(<path d="M3 8h17l-5-5M21 16H4l5 5" />);
export const PassIcon = icon(<path d="M6 6l12 12M18 6 6 18" />);
export const UndoIcon = icon(<path d="M9 7 4 12l5 5M4.5 12H14a6 6 0 0 1 6 6v1" />);
export const InfoIcon = icon(<path d="M12 11v6M12 7.2v.1" />);
export const ChevronIcon = icon(<path d="m7 10 5 5 5-5" />);
export const CheckIcon = icon(<path d="m5 13 4.5 4.5L19 7" />);
