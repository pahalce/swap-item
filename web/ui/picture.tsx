import { useCallback, useState } from "react";
import type { ReactNode } from "react";
import type { Item } from "../contract.ts";
import { firstLetter, nameOf } from "./item.ts";

export const withSafariStillFrame = (src: string) => `${src}#t=0.1`;

const filling = "pointer-events-none block size-full object-cover";

export function useBroken(src: string | null) {
  const [broken, setBroken] = useState<string | null>(null);
  const onError = useCallback(() => setBroken(src), [src]);
  const failedBeforeHydration = useCallback(
    (el: HTMLImageElement | HTMLVideoElement | null) => {
      if (el && ("poster" in el ? el.error : el.complete && !el.naturalWidth)) {
        setBroken(src);
      }
    },
    [src],
  );
  return { usable: src !== null && src !== broken, watch: { onError, ref: failedBeforeHydration } };
}

export function Letter({ item }: { item: Item }) {
  return (
    <span
      aria-hidden="true"
      data-letter
      className="grid size-full place-items-center bg-well font-display text-[1.4em] leading-none font-bold text-sub"
    >
      {firstLetter(item)}
    </span>
  );
}

export type Urgency = keyof typeof loadings;
const loadings = {
  first: { loading: "eager", fetchPriority: "high" },
  soon: { loading: "eager", fetchPriority: "low" },
  later: { loading: "lazy", fetchPriority: "auto" },
} as const;

export function Thumbnail({ item, needed = "soon" }: { item: Item; needed?: Urgency }) {
  const photo = useBroken(item.photo);
  const video = useBroken(item.video);
  if (item.photo && photo.usable) {
    return (
      <img
        {...photo.watch}
        className={filling}
        src={item.photo}
        alt=""
        draggable={false}
        decoding="async"
        {...loadings[needed]}
        referrerPolicy="no-referrer"
      />
    );
  }
  if (item.video && video.usable) {
    return (
      <video
        {...video.watch}
        className={filling}
        src={withSafariStillFrame(item.video)}
        muted
        playsInline
        preload={needed === "later" ? "none" : "metadata"}
        tabIndex={-1}
        aria-hidden="true"
      />
    );
  }
  return <Letter item={item} />;
}

const fits = { cover: "size-full min-h-0 object-cover", contain: "object-contain" };

export function Showcase({
  item,
  fit,
  className = "",
  fallback = null,
}: {
  item: Item;
  fit: keyof typeof fits;
  className?: string;
  fallback?: ReactNode;
}) {
  const video = useBroken(item.video);
  const photo = useBroken(item.photo);
  if (item.video && video.usable) {
    return (
      <video
        {...video.watch}
        data-drawer-no-drag
        className={`size-full bg-ink object-contain ${className}`}
        controls
        playsInline
        preload="metadata"
        src={withSafariStillFrame(item.video)}
        poster={item.photo ?? undefined}
        aria-label={`${nameOf(item)}の動画`}
      />
    );
  }
  if (item.photo && photo.usable) {
    return (
      <img
        {...photo.watch}
        className={`${fits[fit]} ${className}`}
        src={item.photo}
        fetchPriority="high"
        alt={`${nameOf(item)}の写真`}
        referrerPolicy="no-referrer"
      />
    );
  }
  return fallback;
}
