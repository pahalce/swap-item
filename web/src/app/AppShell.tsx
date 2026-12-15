import type { ReactNode } from "react";
import { Link, useLocation } from "wouter";
import { Button } from "@/shared/ui/Button.tsx";
import { Icon } from "@/shared/ui/Icon.tsx";
import type { IconName } from "@/shared/ui/Icon.tsx";
import { routes } from "./routes.ts";
import styles from "./AppShell.module.css";

const tabs: ReadonlyArray<{ href: string; label: string; icon: IconName }> = [
  { href: routes.catalog, label: "みんなの商品", icon: "grid" },
  { href: routes.inventory, label: "自分の商品", icon: "box" },
];

// The frame around every page: brand, the two lists, help and sign-out.
// On a phone the lists move to a bar at the bottom, within reach of a thumb.
export function AppShell({
  children,
  onLogout,
  bare = false,
}: {
  children: ReactNode;
  // Present while signed in. Resolves once the session is gone.
  onLogout?: (() => Promise<void>) | undefined;
  // Brand only, for pages opened from a chat link that are not part of the lists.
  bare?: boolean;
}) {
  const [location] = useLocation();
  const showTabs = !bare && onLogout !== undefined;
  return (
    <div className={styles.frame} data-tabs={showTabs ? "" : undefined}>
      <a className={styles.skip} href="#main">
        本文へ移動
      </a>
      <header className={styles.header}>
        <div className={styles.bar}>
          <Link className={styles.brand} href={routes.catalog}>
            <span className={styles.logo}>
              <Icon name="swap" size={22} />
            </span>
            swap-item
          </Link>
          {showTabs ? (
            <nav className={styles.tabs} aria-label="メイン">
              {tabs.map(({ href, label, icon }) => (
                <Link
                  key={href}
                  className={styles.tab}
                  href={href}
                  aria-current={location === href ? "page" : undefined}
                >
                  <span className={styles.tabIcon}>
                    <Icon name={icon} size={22} />
                  </span>
                  {label}
                </Link>
              ))}
            </nav>
          ) : null}
          {bare ? null : (
            <div className={styles.end}>
              <Button variant="ghost" render={<a href={routes.guide} />}>
                <Icon name="help" size={20} />
                <span className={styles.endLabel}>使い方</span>
              </Button>
              {onLogout ? (
                <Button
                  variant="ghost"
                  onClick={onLogout}
                  pendingAnnouncement="ログアウトしています"
                >
                  <Icon name="logout" size={20} />
                  <span className={styles.endLabel}>ログアウト</span>
                </Button>
              ) : null}
            </div>
          )}
        </div>
      </header>
      <main id="main" className={styles.main} tabIndex={-1}>
        {children}
      </main>
    </div>
  );
}
