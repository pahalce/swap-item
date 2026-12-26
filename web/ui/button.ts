const shape =
  "inline-grid place-items-center text-center font-display font-bold transition-transform duration-140 ease-out pressed:scale-97 aria-disabled:opacity-50 disabled:opacity-50 data-disabled:opacity-50";

const sizes = {
  regular: "min-h-50 px-24 py-8 rounded-tile text-base",
  tight: "min-h-50 px-8 py-8 whitespace-nowrap rounded-tile text-base",
  small: "min-h-44 whitespace-nowrap px-16 py-8 rounded-small text-note",
};
const looks = {
  ink: "text-card bg-ink hover:bg-ink-soft",
  trade: "text-card bg-trade hover:bg-trade-deep",
  quiet: "text-ink bg-hush-strong hover:bg-hush-hover",
  paper: "text-trade bg-card",
  bare: "text-card",
};

export const buttonStyle = (look: keyof typeof looks, size: keyof typeof sizes = "regular") =>
  `${shape} ${sizes[size]} ${looks[look]}`;
