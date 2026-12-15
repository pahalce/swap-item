import type { ReactNode } from "react";
import { Icon } from "./Icon.tsx";
import styles from "./MediaCard.module.css";

export type CardMedia =
  | { kind: "video"; src: string; label: string }
  | { kind: "photo"; src: string; alt: string }
  | { kind: "none"; label: string };

// A card with a 3:2 picture on top. The picture area keeps its size while the media
// loads, and when there is none, so a grid of cards does not shift.
export function MediaCard({ media, children }: { media: CardMedia; children: ReactNode }) {
  return (
    <article className={styles.card}>
      <div className={styles.media}>
        {media.kind === "video" ? (
          <video src={media.src} aria-label={media.label} controls playsInline preload="metadata" />
        ) : null}
        {media.kind === "photo" ? (
          <img
            src={media.src}
            alt={media.alt}
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            width={900}
            height={600}
          />
        ) : null}
        {media.kind === "none" ? (
          <span className={styles.placeholder}>
            <Icon name="image" size={28} />
            {media.label}
          </span>
        ) : null}
      </div>
      <div className={styles.body}>{children}</div>
    </article>
  );
}

// The same shape as a card, shown while the list loads.
export function MediaCardSkeleton() {
  return (
    <div className={styles.card} aria-hidden="true">
      <div className={`${styles.media} ${styles.shimmer}`} />
      <div className={styles.body}>
        <span className={`${styles.line} ${styles.shimmer}`} data-width="70" />
        <span className={`${styles.line} ${styles.shimmer}`} data-width="100" />
        <span className={`${styles.line} ${styles.shimmer}`} data-width="40" />
      </div>
    </div>
  );
}

export function CardGrid({ children, label }: { children: ReactNode; label: string }) {
  return (
    <ul className={styles.grid} aria-label={label}>
      {children}
    </ul>
  );
}
