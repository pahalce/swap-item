import { Button } from "@/shared/ui/Button.tsx";
import { EmptyState } from "@/shared/ui/EmptyState.tsx";
import { Notice } from "@/shared/ui/Notice.tsx";
import { useWatch } from "./query.ts";
import styles from "./WatchPage.module.css";

// The video of an item offered in a proposal. The chat links here so the person can
// look before they answer.
export function WatchPage({ id }: { id: string }) {
  const watch = useWatch(id);
  return (
    <section className={styles.page}>
      <title>交換相手の動画 | swap-item</title>
      <h1 className={styles.title}>交換相手の動画</h1>
      {watch.isPending ? <div className={styles.frame} aria-busy="true" /> : null}
      {watch.isError ? (
        <Notice
          tone="error"
          title="動画を読み込めませんでした"
          action={
            <Button variant="outline" onClick={() => void watch.refetch()}>
              もう一度読み込む
            </Button>
          }
        />
      ) : null}
      {watch.data?.ok ? (
        <>
          <video
            className={styles.frame}
            src={watch.data.value}
            aria-label="交換相手の品の動画"
            controls
            playsInline
            preload="metadata"
          />
          <p className={styles.lead}>
            確認したらチャットに戻り、提案に承認か辞退で答えてください。
          </p>
        </>
      ) : null}
      {watch.data?.ok === false && watch.data.error === "not_found" ? (
        <EmptyState icon="alert" title="この動画は閲覧できません">
          提案が終了したか、あなたが受け取る品ではありません。
        </EmptyState>
      ) : null}
    </section>
  );
}
