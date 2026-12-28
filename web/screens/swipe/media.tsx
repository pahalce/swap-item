import { useCallback, useEffect, useRef } from "react";
import type { Item } from "../../contract.ts";
import { useHydrated } from "../../ui/hydrated.ts";
import { Thumbnail, useBroken } from "../../ui/picture.tsx";
import type { Urgency } from "../../ui/picture.tsx";
import { prefersReducedMotion } from "../../ui/reduced-motion.ts";
import { withSafariStillFrame } from "../../ui/still-frame.ts";

const keepStillFrame = () => undefined;

const autoplayEndsAtSecond = 4.5;
const autoplayRemains = ({ ended, currentTime }: HTMLVideoElement) =>
  !ended && currentTime < autoplayEndsAtSecond;

export function MovingPicture({
  item,
  playing,
  needed,
}: {
  item: Item;
  playing: boolean;
  needed: Urgency;
}) {
  const { usable, watch } = useBroken(item.video);
  const video = useRef<HTMLVideoElement>(null);
  const hydrated = useHydrated();
  const { ref: watchFailure } = watch;
  const attach = useCallback(
    (el: HTMLVideoElement | null) => {
      video.current = el;
      watchFailure(el);
    },
    [watchFailure],
  );
  useEffect(() => {
    const el = video.current;
    if (!el) {
      return;
    }
    const allowAutoplayOnIos = () => {
      el.muted = true;
    };
    allowAutoplayOnIos();
    if (playing && autoplayRemains(el) && !prefersReducedMotion()) {
      el.play().catch(keepStillFrame);
    } else {
      el.pause();
    }
  }, [playing, item.video, hydrated]);
  if (!hydrated && needed !== "first") {
    return null;
  }
  if (!item.video || !usable) {
    return <Thumbnail item={{ ...item, video: null }} needed={needed} />;
  }
  return (
    <video
      ref={attach}
      onError={watch.onError}
      onTimeUpdate={({ currentTarget }) => {
        if (!autoplayRemains(currentTarget)) {
          currentTarget.pause();
        }
      }}
      className="pointer-events-none size-full object-cover"
      src={withSafariStillFrame(item.video)}
      poster={item.photo ?? undefined}
      muted
      playsInline
      disablePictureInPicture
      preload={needed === "later" ? "metadata" : "auto"}
      aria-hidden="true"
      tabIndex={-1}
    />
  );
}
