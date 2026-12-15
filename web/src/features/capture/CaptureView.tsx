import { Progress, ProgressIndicator, ProgressTrack } from "@ui-sdk/react/progress";
import { useEffect, useRef } from "react";
import type { ReactNode } from "react";
import { Button } from "@/shared/ui/Button.tsx";
import { Icon } from "@/shared/ui/Icon.tsx";
import type { IconName } from "@/shared/ui/Icon.tsx";
import { canSend, maxSeconds } from "./machine.ts";
import type { CaptureStep, Problem } from "./machine.ts";
import styles from "./CaptureView.module.css";

export type CaptureScreen = CaptureStep | { step: "checking" } | { step: "check_failed" };

type Actions = {
  onRecord: () => void;
  onStop: () => void;
  onFile: (file: File) => void;
  onRetake: () => void;
  onSend: () => void;
  onLeave: () => void;
  onRecheck: () => void;
};

function problemText(problem: Problem) {
  switch (problem.kind) {
    case "empty":
      return "動画を記録できませんでした。もう一度撮影してください。";
    case "too_large":
      return "動画が長すぎます。短く撮り直してください。";
    case "offline":
      return "送れませんでした。通信状況を確認して、もう一度お試しください。";
    case "rejected":
      return problem.message ?? "送れませんでした。もう一度お試しください。";
  }
}

const stages = ["撮影", "確認", "完了"];

function stageOf(step: CaptureScreen["step"]) {
  if (step === "review" || step === "sending") {
    return 1;
  }
  return step === "done" ? 2 : 0;
}

// Where the person is in the three steps. The current one is marked for screen readers.
function Stages({ current }: { current: number }) {
  return (
    <ol className={styles.stages} aria-label="手順">
      {stages.map((label, index) => (
        <li
          key={label}
          className={styles.stage}
          data-state={index < current ? "done" : index === current ? "current" : "todo"}
          aria-current={index === current ? "step" : undefined}
        >
          <span className={styles.stageMark}>
            {index < current ? <Icon name="check" size={14} /> : index + 1}
          </span>
          {label}
        </li>
      ))}
    </ol>
  );
}

function LivePicture({ stream }: { stream: MediaStream | null }) {
  const video = useRef<HTMLVideoElement>(null);
  // `srcObject` has no attribute form, so it is set on the element.
  useEffect(() => {
    if (video.current) {
      video.current.srcObject = stream;
    }
  }, [stream]);
  return (
    <video
      ref={video}
      className={styles.picture}
      aria-label="カメラの映像"
      playsInline
      muted
      autoPlay
    />
  );
}

function Message({
  icon,
  title,
  children,
  action,
}: {
  icon: IconName;
  title: string;
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className={styles.message}>
      <span className={styles.messageIcon}>
        <Icon name={icon} size={30} />
      </span>
      <h1 className={styles.title}>{title}</h1>
      <p className={styles.lead}>{children}</p>
      {action}
    </div>
  );
}

export function CaptureView({
  screen,
  stream,
  clipUrl,
  actions,
}: {
  screen: CaptureScreen;
  // The live camera picture while it is on.
  stream: MediaStream | null;
  // An object URL for the recorded clip while it is being reviewed.
  clipUrl: string | null;
  actions: Actions;
}) {
  const file = useRef<HTMLInputElement>(null);

  if (screen.step === "checking") {
    return (
      <section className={styles.panel} aria-busy="true">
        <p className={styles.lead} role="status">
          リンクを確認しています…
        </p>
      </section>
    );
  }
  if (screen.step === "check_failed") {
    return (
      <section className={styles.panel}>
        <Message
          icon="alert"
          title="リンクを確認できませんでした"
          action={
            <Button size="l" block onClick={actions.onRecheck}>
              もう一度確認する
            </Button>
          }
        >
          通信状況を確認して、もう一度お試しください。
        </Message>
      </section>
    );
  }
  if (screen.step === "gone") {
    return (
      <section className={styles.panel}>
        {screen.reason === "uploaded" ? (
          <Message
            icon="check"
            title="撮影済みです"
            action={
              <Button size="l" block onClick={actions.onLeave}>
                チャットに戻る
              </Button>
            }
          >
            チャットに戻って<strong>「撮影したよ」</strong>と送ってください。
          </Message>
        ) : (
          <Message icon="alert" title="このリンクは使えません">
            有効期限が切れたか、すでに使われています。チャットでもう一度リンクをもらってください。
          </Message>
        )}
      </section>
    );
  }
  if (screen.step === "done") {
    return (
      <section className={styles.panel}>
        <Stages current={2} />
        <Message
          icon="check"
          title="撮影できました"
          action={
            <Button size="l" block onClick={actions.onLeave}>
              チャットに戻る
            </Button>
          }
        >
          チャットに戻って<strong>「撮影したよ」</strong>と送ってください。
        </Message>
      </section>
    );
  }

  const reviewing = screen.step === "review" || screen.step === "sending";
  return (
    <section className={styles.panel}>
      <Stages current={stageOf(screen.step)} />
      <h1 className={styles.title}>{reviewing ? "この動画で送りますか？" : "商品を撮影"}</h1>
      {reviewing ? null : (
        <p className={styles.lead}>全体・型番・傷・動く様子を、ゆっくり映してください。</p>
      )}

      <div className={styles.stage16} data-recording={screen.step === "recording" ? "" : undefined}>
        {screen.step === "ready" || screen.step === "recording" ? (
          <LivePicture stream={stream} />
        ) : null}
        {reviewing && clipUrl ? (
          <video
            className={styles.picture}
            src={clipUrl}
            aria-label="撮影した動画"
            controls
            playsInline
          />
        ) : null}
        {screen.step === "opening" ? (
          <p className={styles.overlay} role="status">
            カメラとマイクを許可してください。
          </p>
        ) : null}
        {screen.step === "fallback" ? (
          <p className={styles.overlay}>
            <Icon name="camera" size={32} />
            端末のカメラアプリで撮影します。
          </p>
        ) : null}
        {screen.step === "recording" ? (
          <span className={styles.live}>
            <span className={styles.liveDot} />
            録画中
          </span>
        ) : null}
      </div>

      {screen.step === "recording" ? (
        <Progress
          className={styles.meter}
          value={screen.seconds}
          max={maxSeconds}
          aria-label="録画時間"
          aria-valuetext={`${screen.seconds}秒、最長${maxSeconds}秒`}
        >
          <span className={styles.meterText}>
            {screen.seconds} / {maxSeconds} 秒
          </span>
          <ProgressTrack className={styles.track}>
            <ProgressIndicator className={styles.indicator} />
          </ProgressTrack>
        </Progress>
      ) : null}

      {screen.step === "sending" ? (
        <Progress
          className={styles.meter}
          value={Math.round(screen.sent * 100)}
          aria-label="送信の進み具合"
        >
          <span className={styles.meterText} role="status">
            送信中… {Math.round(screen.sent * 100)}%
          </span>
          <ProgressTrack className={styles.track}>
            <ProgressIndicator className={styles.indicator} />
          </ProgressTrack>
        </Progress>
      ) : null}

      {screen.step === "review" && screen.problem ? (
        <p className={styles.problem} role="alert">
          <Icon name="alert" size={18} />
          {problemText(screen.problem)}
        </p>
      ) : null}

      <div className={styles.actions}>
        {screen.step === "ready" ? (
          <Button size="l" block onClick={actions.onRecord}>
            <span className={styles.recordDot} />
            撮影を開始
          </Button>
        ) : null}
        {screen.step === "recording" ? (
          <Button size="l" block variant="outline" onClick={actions.onStop}>
            <span className={styles.stopSquare} />
            停止
          </Button>
        ) : null}
        {screen.step === "fallback" ? (
          <>
            <input
              ref={file}
              className={styles.file}
              type="file"
              accept="video/*"
              capture="environment"
              aria-label="動画ファイル"
              tabIndex={-1}
              onChange={(event) => {
                const chosen = event.currentTarget.files?.[0];
                if (chosen) {
                  actions.onFile(chosen);
                }
              }}
            />
            <Button size="l" block onClick={() => file.current?.click()}>
              <Icon name="camera" />
              端末のカメラで撮る
            </Button>
          </>
        ) : null}
        {reviewing ? (
          <>
            {canSend(screen) || screen.step === "sending" ? (
              <Button
                size="l"
                block
                disabled={screen.step === "sending"}
                focusableWhenDisabled
                onClick={actions.onSend}
              >
                {screen.step === "sending" ? "送信しています…" : "送る"}
              </Button>
            ) : null}
            <Button
              size="l"
              block
              variant="ghost"
              disabled={screen.step === "sending"}
              onClick={actions.onRetake}
            >
              <Icon name="retry" size={18} />
              撮り直す
            </Button>
          </>
        ) : null}
      </div>
    </section>
  );
}
