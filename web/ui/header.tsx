import { useEffect } from "react";
import type { ReactNode } from "react";
import { PersonIcon, SwapIcon } from "./icons.tsx";
import { Link } from "./link.tsx";

let lastUnanswered = 0;
export const unansweredSoFar = () => lastUnanswered;

export type Section = "swipe" | "matches" | "search" | "mine" | "account" | "other";

const tab =
  "flex min-h-44 min-w-0 items-center text-body whitespace-nowrap text-sub transition-colors before:w-8 before:content-[''] after:w-8 after:content-[''] hover:text-ink aria-[current]:text-ink wide:text-base wide:before:w-15 wide:after:w-15 narrow:text-note narrow:before:w-5 narrow:after:w-5";

function Count({ value }: { value: number }) {
  return value ? (
    <span
      key={value}
      aria-label={`あなたが決めるマッチ${value}件`}
      className="ml-5 inline-grid min-h-[max(20px,1.4em)] min-w-[max(20px,1.4em)] flex-none place-items-center rounded-full bg-trade px-6 text-label leading-none text-card tabular-nums transition-transform duration-260 ease-out motion-safe:starting:[scale:1.3]"
    >
      {value}
    </span>
  ) : null;
}

export function Header({
  section,
  unanswered,
  signedIn = true,
  children,
}: {
  section: Section;
  unanswered: number;
  signedIn?: boolean;
  children?: ReactNode;
}) {
  useEffect(() => {
    lastUnanswered = unanswered;
  }, [unanswered]);
  return (
    <header
      className={`flex items-center justify-between ${signedIn ? "" : "max-wide:flex-wrap"} py-6 pr-5 pl-12 after:flex-[0_9999_11px] after:content-[''] wide:min-h-60 wide:after:content-none narrow:pr-10 narrow:after:content-none wide:px-[max(30px,calc(50%-570px))] narrow:pl-4 tiny:flex-wrap ${unanswered ? "max-[22.4375rem]:flex-wrap max-[22.4375rem]:pr-10 max-[22.4375rem]:after:content-none" : ""}`}
    >
      <a
        href="/items"
        className={`mr-41 items-center gap-9 font-display text-[1.25rem] font-bold tracking-[-0.02em] ${signedIn ? "hidden wide:flex" : "flex max-wide:w-full max-wide:px-8"}`}
      >
        <SwapIcon className="size-34 rounded-chip bg-trade p-6 text-card" />
        <span className="min-w-[5.5em]">swap-item</span>
      </a>
      <nav className="flex min-w-0 font-display font-bold tiny:contents">
        <Link
          href="/items/swipe"
          ready
          aria-current={section === "swipe" ? "page" : undefined}
          className={tab}
        >
          スワイプ
        </Link>
        <Link
          href="/items/proposals"
          ready
          aria-current={section === "matches" ? "page" : undefined}
          className={tab}
        >
          マッチ
          <Count value={unanswered} />
        </Link>
        <a href="/items" aria-current={section === "search" ? "page" : undefined} className={tab}>
          さがす
        </a>
        <a
          href="/items/mine"
          aria-current={section === "mine" ? "page" : undefined}
          className={tab}
        >
          自分の品
        </a>
      </nav>
      <div className="ml-auto flex items-center">{children}</div>
    </header>
  );
}

function AccountLink({ current }: { current: boolean }) {
  return (
    <a
      href="/account"
      aria-label="アカウント"
      aria-current={current ? "page" : undefined}
      className="grid size-44 place-items-center rounded-full text-[1.5rem] text-sub hover:text-ink aria-[current]:text-ink"
    >
      <PersonIcon />
    </a>
  );
}

export function Shortcuts({
  section = "other",
  signedIn = true,
}: {
  section?: Section;
  signedIn?: boolean;
}) {
  return (
    <>
      <a
        href="/guide"
        className={`px-12 py-12 text-note text-sub hover:text-ink ${signedIn ? "hidden wide:block" : ""}`}
      >
        使い方
      </a>
      {signedIn ? <AccountLink current={section === "account"} /> : null}
    </>
  );
}
