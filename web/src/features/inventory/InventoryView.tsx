import { Fragment } from "react";
import { itemHeading, itemMedia, itemSummary } from "@/domain/item.ts";
import type { OwnItem } from "@/domain/item.ts";
import type { MatchingReport } from "@/domain/report.ts";
import { Badge, Tags } from "@/shared/ui/Badge.tsx";
import { Button } from "@/shared/ui/Button.tsx";
import { EmptyState } from "@/shared/ui/EmptyState.tsx";
import { Icon } from "@/shared/ui/Icon.tsx";
import { CardGrid, MediaCard, MediaCardSkeleton } from "@/shared/ui/MediaCard.tsx";
import type { CardMedia } from "@/shared/ui/MediaCard.tsx";
import { Notice } from "@/shared/ui/Notice.tsx";
import { checkedAtText, reportAdvice, reportStats } from "./report.ts";
import type { ReportAdvice } from "./report.ts";
import { statusBadge, wantedAlternatives } from "./status.ts";
import styles from "./InventoryView.module.css";

export type InventoryState =
  | { status: "loading" }
  | { status: "failed"; retry: () => void }
  | {
      status: "ready";
      items: ReadonlyArray<OwnItem>;
      // undefined until the report has been read; null until the first search has run.
      report: MatchingReport | undefined;
    };

const advice: Record<ReportAdvice, string> = {
  answer: "確認が必要な提案があります。AIに「交換の提案を見せて」と伝えてください。",
  wait: "あなたは承認済みです。全員が承認すると交換が成立します。",
  searching: "回答待ちの提案はありません。次の探索でまた相手を探します。",
  idle: "現在、探索対象の品はありません。",
};

function cardMedia(item: OwnItem): CardMedia {
  const media = itemMedia(item);
  const name = itemHeading(item);
  if (media.kind === "video") {
    return { ...media, label: `${name}の動画` };
  }
  return media.kind === "photo"
    ? { ...media, alt: `${name}の写真` }
    : { kind: "none", label: "画像未登録" };
}

function OwnCard({ item }: { item: OwnItem }) {
  const badge = statusBadge(item.status);
  const summary = itemSummary(item);
  const wanted = wantedAlternatives(item);
  return (
    <MediaCard media={cardMedia(item)}>
      <Badge tone={badge.tone}>{badge.label}</Badge>
      <h2 className={styles.name}>{itemHeading(item)}</h2>
      {summary ? <p className={styles.summary}>{summary}</p> : null}
      <Tags tags={item.tags} />
      <dl className={styles.conditions}>
        {item.preference ? (
          <div>
            <dt>希望メモ（自分用）</dt>
            <dd className={styles.memo}>{item.preference}</dd>
          </div>
        ) : null}
        <div>
          <dt>探索条件</dt>
          {wanted.length > 0 ? (
            <dd className={styles.wanted}>
              {wanted.map((alternative, index) => (
                <Fragment key={alternative.join("\u0000")}>
                  {index > 0 ? <span className={styles.or}>または</span> : null}
                  <span className={styles.alternative}>{alternative.join(" ＋ ")}</span>
                </Fragment>
              ))}
            </dd>
          ) : (
            <dd className={styles.unset}>未設定 · AIに希望を伝えて探索を始めましょう</dd>
          )}
        </div>
      </dl>
    </MediaCard>
  );
}

function ReportPanel({ report }: { report: MatchingReport | undefined }) {
  if (report === undefined) {
    return null;
  }
  return (
    <section className={styles.report} aria-labelledby="report-title" aria-live="polite">
      <div className={styles.reportHead}>
        <h2 id="report-title" className={styles.reportTitle}>
          マッチングレポート
        </h2>
        {report ? (
          <p className={styles.checked}>
            {checkedAtText(report.checkedAt)}（日本時間）集計 · 15分ごと
          </p>
        ) : null}
      </div>
      {report ? (
        <>
          <dl className={styles.stats}>
            {reportStats(report).map(({ label, value }) => (
              <div
                key={label}
                className={styles.stat}
                data-attention={label === "あなたの回答待ち" && value > 0 ? "" : undefined}
              >
                <dt>{label}</dt>
                <dd>
                  {value}
                  <span className={styles.unit}> 件</span>
                </dd>
              </div>
            ))}
          </dl>
          <p className={styles.advice}>{advice[reportAdvice(report)]}</p>
          {report.drafts > 0 ? (
            <p className={styles.advice}>
              条件未設定の品は探索が始まっていません。AIに「希望メモをもとに交換条件を相談したい」と伝えてください。
            </p>
          ) : null}
        </>
      ) : (
        <p className={styles.advice}>初回の集計を待っています。15分ごとに状況をお知らせします。</p>
      )}
    </section>
  );
}

export function InventoryView({ state }: { state: InventoryState }) {
  return (
    <>
      <header className={styles.heading}>
        <h1 className={styles.title}>自分の商品</h1>
        <p className={styles.lead}>
          {state.status === "ready" ? `登録商品 ${state.items.length}件 · ` : ""}
          交換は参加者全員の承認で成立します。
        </p>
      </header>

      {state.status === "loading" ? (
        <div aria-busy="true" aria-label="商品を読み込んでいます">
          <CardGrid label="読み込み中">
            {Array.from({ length: 3 }, (_, index) => (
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
        <EmptyState
          icon="chat"
          title="まだ商品がありません"
          action={
            <Button variant="outline" render={<a href="/guide" />}>
              使い方を見る
            </Button>
          }
        >
          ChatGPT・Museに「出品したい」と伝えると、撮影用のリンクが届きます。
        </EmptyState>
      ) : null}

      {state.status === "ready" && state.items.length > 0 ? (
        <>
          <ReportPanel report={state.report} />
          <Notice title="新しい品はチャットから登録">
            ChatGPT・Museに「出品したい」と伝え、届いたリンクで動画を撮影してください。チャットに戻り、AIが作った登録案と交換の希望を確認します。
            <a href="/guide">使い方を見る</a>
          </Notice>
          <div className={styles.list}>
            <CardGrid label="自分の商品">
              {state.items.map((item) => (
                <li key={item.id}>
                  <OwnCard item={item} />
                </li>
              ))}
            </CardGrid>
          </div>
        </>
      ) : null}
    </>
  );
}
