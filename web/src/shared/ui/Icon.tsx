// Line icons drawn on a 24px grid. They are decoration: the text next to an icon, or
// the control's `aria-label`, names what it does.
const paths = {
  swap: "M4 8.5h15l-4-4M20 15.5H5l4 4",
  search: "M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13ZM15.5 15.5 20 20",
  close: "M6 6l12 12M18 6 6 18",
  eye: "M2.5 12s3.5-6.5 9.5-6.5 9.5 6.5 9.5 6.5-3.5 6.5-9.5 6.5S2.5 12 2.5 12ZM12 14.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z",
  eyeOff:
    "M4 4l16 16M9.9 5.8c.7-.2 1.4-.3 2.1-.3 6 0 9.5 6.5 9.5 6.5-.7 1.2-1.6 2.3-2.6 3.3M6.2 7.7C4.7 8.9 3.4 10.4 2.5 12c0 0 3.5 6.5 9.5 6.5 1.3 0 2.6-.3 3.8-.8M10.2 10.3a2.5 2.5 0 0 0 3.5 3.5",
  chevronLeft: "M14.5 6l-6 6 6 6",
  chevronRight: "M9.5 6l6 6-6 6",
  grid: "M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z",
  box: "M3.5 8 12 3.5 20.5 8v8L12 20.5 3.5 16V8ZM3.5 8l8.5 4.5L20.5 8M12 12.5v8",
  help: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM9.5 9.5a2.5 2.5 0 1 1 3.7 2.2c-.8.4-1.2 1-1.2 1.8M12 16.5v.2",
  logout: "M9 4H5v16h4M15 8l4 4-4 4M19 12H9",
  camera: "M4 8h3l1.5-2.5h7L17 8h3v11H4V8ZM12 16.5a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4Z",
  check: "M5 12.5l5 5 9-10.5",
  alert: "M12 4 2.5 20h19L12 4ZM12 10v4.5M12 17.2v.2",
  chat: "M4 5h16v11H9l-5 4V5Z",
  retry: "M5 12a7 7 0 1 0 2.2-5.1M5 4.5V8h3.5",
  image: "M4 5h16v14H4V5ZM4 15l4.5-4.5 4 4 2.5-2.5 5 5M15.5 9.2v.2",
} as const;

export type IconName = keyof typeof paths;

export function Icon({ name, size = 20 }: { name: IconName; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d={paths[name]} />
    </svg>
  );
}
