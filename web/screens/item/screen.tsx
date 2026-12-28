import { useEffect, useRef, useState } from "react";
import type { ItemData } from "../../contract.ts";
import { buttonStyle } from "../../ui/button.ts";
import { panelStyle } from "../../ui/frame-style.ts";
import { Page } from "../../ui/frame.tsx";
import { detailsOf, nameOf } from "../../ui/item.ts";
import { Link } from "../../ui/navigation.tsx";
import { Showcase } from "../../ui/picture.tsx";
import { Tags } from "../../ui/tags.tsx";
import type { ItemClient } from "./client.ts";
import { Deal } from "./deal.tsx";
import { missing } from "./words.ts";

function Missing({ justNow }: { justNow: boolean }) {
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (justNow) {
      title.current?.focus();
    }
  }, [justNow]);
  return (
    <section className={panelStyle}>
      <h1 ref={title} tabIndex={-1}>
        {missing.title}
      </h1>
      <p className="mt-6 mb-20 text-body text-sub">{missing.text}</p>
      <Link href="/items/swipe" className={buttonStyle("ink")}>
        スワイプで探す
      </Link>
    </section>
  );
}

export function ItemScreen({
  loaded,
  client,
  onLiked = () => undefined,
}: {
  loaded: ItemData;
  client: ItemClient;
  onLiked?: () => void;
}) {
  const [data, setData] = useState(loaded);
  const { opened, unanswered } = data;
  if (!opened) {
    return (
      <Page section="other" unanswered={unanswered}>
        <Missing justNow={data !== loaded} />
      </Page>
    );
  }
  const { item, relation } = opened;
  const about = detailsOf(item);
  return (
    <Page section="other" unanswered={unanswered}>
      <article data-surface className={panelStyle}>
        <Showcase
          item={item}
          fit="contain"
          className="mb-18 max-h-[46dvh] w-full rounded-photo bg-well"
        />
        <h1 tabIndex={-1}>{nameOf(item)}</h1>
        {about ? <p className="mt-6 text-body whitespace-pre-line text-sub">{about}</p> : null}
        <Tags tags={item.tags} className="mt-16" />
      </article>
      {relation.kind === "mine" ? null : (
        <Deal
          item={item}
          relation={relation}
          client={client}
          onAnswer={(now) => {
            if (now) {
              setData(now);
            }
            onLiked();
          }}
        />
      )}
    </Page>
  );
}
