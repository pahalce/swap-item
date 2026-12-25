import { useEffect, useRef, useState } from "react";
import { nameOf } from "./client.ts";
import type { Card } from "./client.ts";

// iOS shows nothing of a paused video until it is asked for a moment after the start.
const firstFrame = (src: string) => src + "#t=0.001";

// An emoji can be several characters long.
const letters = new Intl.Segmenter("ja");
const firstLetter = (text: string) =>
  letters.segment(text)[Symbol.iterator]().next().value?.segment;

export function Media({
  item,
  playing = false,
  eager = false,
}: {
  item: Card;
  playing?: boolean;
  eager?: boolean;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const [broken, setBroken] = useState<string | null>(null);
  useEffect(() => {
    const el = video.current;
    if (!el) {
      return;
    }
    // React does not write the attribute, and iOS only autoplays muted videos.
    el.muted = true;
    if (playing && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
      // Refused in Low Power Mode: the first frame stays, and the details have controls.
      el.play().catch(() => undefined);
    } else {
      el.pause();
    }
  }, [playing, item.video]);
  if (item.video && item.video !== broken) {
    return (
      <video
        onError={() => setBroken(item.video)}
        ref={video}
        data-media
        src={firstFrame(item.video)}
        muted
        loop
        playsInline
        disablePictureInPicture
        preload={eager ? "auto" : "metadata"}
        aria-hidden="true"
        tabIndex={-1}
      />
    );
  }
  if (item.photo && item.photo !== broken) {
    return (
      <img
        onError={() => setBroken(item.photo)}
        data-media
        src={item.photo}
        alt=""
        draggable={false}
        decoding="async"
        referrerPolicy="no-referrer"
      />
    );
  }
  return (
    <span data-media data-empty aria-hidden="true">
      {firstLetter(nameOf(item))}
    </span>
  );
}
