import { Input, InputClear, InputGroup } from "@ui-sdk/react/input";
import type { FormEvent } from "react";
import { itemHeading, itemMedia, itemSummary } from "@/domain/item.ts";
import type { CatalogItem } from "@/domain/item.ts";
import { Tags } from "@/shared/ui/Badge.tsx";
import { Button } from "@/shared/ui/Button.tsx";
import { EmptyState } from "@/shared/ui/EmptyState.tsx";
import { Icon } from "@/shared/ui/Icon.tsx";
import { CardGrid, MediaCard, MediaCardSkeleton } from "@/shared/ui/MediaCard.tsx";
import type { CardMedia } from "@/shared/ui/MediaCard.tsx";
import { Notice } from "@/shared/ui/Notice.tsx";
import { Pager } from "@/shared/ui/Pager.tsx";
import { knownPages, offsetOf, pageOf } from "./paging.ts";
import type { CatalogSearch } from "./paging.ts";
import styles from "./CatalogView.module.css";

export type CatalogState =
  | { status: "loading" }
  | { status: "failed"; retry: () => void }
  | {
      status: "ready";
      items: ReadonlyArray<CatalogItem>;
      limit: number;
      hasNext: boolean;
      // True while a different page is on its way and the old one is still shown.
      stale: boolean;
    };

function cardMedia(item: CatalogItem): CardMedia {
  const media = itemMedia(item);
  const name = itemHeading(item);
  if (media.kind === "video") {
    return { ...media, label: `${name}の動画` };
  }
  return media.kind === "photo"
    ? { ...media, alt: `${name}の写真` }
    : { kind: "none", label: "画像未登録" };
}

function ItemCard({ item }: { item: CatalogItem }) {
  const summary = itemSummary(item);
  return (
    <MediaCard media={cardMedia(item)}>
      <h2 className={styles.name}>{itemHeading(item)}</h2>
      {summary ? <p className={styles.summary}>{summary}</p> : null}
      <Tags tags={item.tags} />
    </MediaCard>
  );
}

export function CatalogView({
  search,
  state,
  hrefOf,
  onSearch,
}: {
  search: CatalogSearch;
  state: CatalogState;
  hrefOf: (search: CatalogSearch) => string;
  onSearch: (search: CatalogSearch) => void;
}) {
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const query = new FormData(event.currentTarget).get("q");
    onSearch({ query: typeof query === "string" ? query.trim() : "", offset: 0 });
  }

  return (
    <>
      <header className={styles.heading}>
        <div>
          <h1 className={styles.title}>みんなの商品</h1>
          <p className={styles.lead}>交換できる商品から、気になるものを探しましょう。</p>
        </div>
        {/* The key resets the field when the query changes from outside, as on "back". */}
        <form key={search.query} role="search" className={styles.search} onSubmit={submit}>
          <InputGroup className={styles.searchBox}>
            <span className={styles.searchIcon}>
              <Icon name="search" size={18} />
            </span>
            <Input
              className={styles.searchInput}
              type="search"
              name="q"
              aria-label="説明・タグで検索"
              placeholder="説明・タグで検索"
              defaultValue={search.query}
              maxLength={200}
              enterKeyHint="search"
              onValueChange={(value, details) => {
                if (details.reason === "clear-press" && value === "" && search.query !== "") {
                  onSearch({ query: "", offset: 0 });
                }
              }}
            />
            <InputClear className={styles.searchClear} aria-label="検索語を消す">
              <Icon name="close" size={16} />
            </InputClear>
          </InputGroup>
          <Button type="submit">検索</Button>
        </form>
      </header>

      {search.query ? (
        <p className={styles.result} role="status">
          「<strong>{search.query}</strong>」の検索結果
        </p>
      ) : null}

      {state.status === "loading" ? (
        <div aria-busy="true" aria-label="商品を読み込んでいます">
          <CardGrid label="読み込み中">
            {Array.from({ length: 6 }, (_, index) => (
              <li key={index}>
                <MediaCardSkeleton />
              </li>
            ))}
          </CardGrid>
        </div>
      ) : null}

      {state.status === "failed" ? (
        <Notice
          tone="error"
          title="商品を読み込めませんでした"
          action={
            <Button variant="outline" onClick={state.retry}>
              <Icon name="retry" size={18} />
              もう一度読み込む
            </Button>
          }
        >
          通信状況を確認して、もう一度お試しください。
        </Notice>
      ) : null}

      {state.status === "ready" && state.items.length === 0 ? (
        search.query ? (
          <EmptyState
            icon="search"
            title="該当する商品がありません"
            action={
              <Button variant="outline" onClick={() => onSearch({ query: "", offset: 0 })}>
                検索を解除
              </Button>
            }
          >
            別の言葉やタグで探してみてください。
          </EmptyState>
        ) : (
          <EmptyState icon="box" title="表示できる商品がまだありません">
            商品が公開されると、ここに並びます。
          </EmptyState>
        )
      ) : null}

      {state.status === "ready" && state.items.length > 0 ? (
        <div className={styles.results} data-stale={state.stale ? "" : undefined}>
          <CardGrid label="商品">
            {state.items.map((item) => (
              <li key={item.id}>
                <ItemCard item={item} />
              </li>
            ))}
          </CardGrid>
        </div>
      ) : null}

      {state.status === "ready" && (search.offset > 0 || state.hasNext) ? (
        <Pager
          label="ページ"
          page={pageOf(search.offset, state.limit)}
          pageCount={knownPages(pageOf(search.offset, state.limit), state.hasNext)}
          hrefOf={(page) => hrefOf({ ...search, offset: offsetOf(page, state.limit) })}
          onPage={(page) => onSearch({ ...search, offset: offsetOf(page, state.limit) })}
        />
      ) : null}
    </>
  );
}
