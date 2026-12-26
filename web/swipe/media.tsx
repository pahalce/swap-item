import { useEffect, useRef, useState } from "react";
import { nameOf } from "./client.ts";
import type { Card } from "./client.ts";

export const withIosStillFrame = (src: string) => src + "#t=0.001";

const graphemes = new Intl.Segmenter("ja");
const firstLetter = (text: string) =>
  graphemes.segment(text)[Symbol.iterator]().next().value?.segment;

const keepStillFrame = () => undefined;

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
    const allowAutoplayOnIos = () => {
      el.muted = true;
    };
    allowAutoplayOnIos();
    if (playing && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
      el.play().catch(keepStillFrame);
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
        src={withIosStillFrame(item.video)}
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
