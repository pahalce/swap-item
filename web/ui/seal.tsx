const sizes = {
  small: "size-22 border-[1.5px] text-[min(0.6875rem,14px)] ring-2 ring-card",
  regular: "size-40 border-[2.5px] text-[min(1.0625rem,24px)] ring-3 ring-card",
  middle: "size-40 border-2 text-[min(0.8125rem,16px)] ring-2 ring-card",
  big: "size-100 border-5 text-[min(2.0625rem,38px)] tracking-[0.02em] ring-4 ring-card",
};

export function Seal({
  label,
  size = "regular",
  className = "",
}: {
  label: string;
  size?: keyof typeof sizes;
  className?: string;
}) {
  return (
    <span
      aria-hidden="true"
      className={`grid flex-none place-items-center rounded-full border-current bg-card font-display leading-none font-bold text-trade ${sizes[size]} ${className}`}
    >
      {label}
    </span>
  );
}

export function EmptySeal({ className = "" }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={`size-40 rounded-full border-2 border-dashed border-faint bg-card ring-3 ring-card ${className}`}
    />
  );
}
