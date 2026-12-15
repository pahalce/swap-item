import type { ReactNode } from "react";
import styles from "./Badge.module.css";

export type BadgeTone = "neutral" | "live" | "pending";

// A short state label. The dot repeats the tone, so the state does not rely on color.
export function Badge({ tone = "neutral", children }: { tone?: BadgeTone; children: ReactNode }) {
  return (
    <span className={styles.badge} data-tone={tone}>
      {children}
    </span>
  );
}

export function Tags({ tags }: { tags: ReadonlyArray<string> }) {
  return (
    <ul className={styles.tags} aria-label="タグ">
      {tags.map((tag) => (
        <li key={tag} className={styles.tag}>
          {tag}
        </li>
      ))}
    </ul>
  );
}
