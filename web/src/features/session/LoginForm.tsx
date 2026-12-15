import { Field, FieldDescription, FieldError, FieldLabel } from "@ui-sdk/react/field";
import {
  PasswordInput,
  PasswordInputControl,
  PasswordInputToggle,
} from "@ui-sdk/react/password-input";
import { useState } from "react";
import type { FormEvent } from "react";
import { Button } from "@/shared/ui/Button.tsx";
import { Icon } from "@/shared/ui/Icon.tsx";
import type { LoginFailure } from "./action.ts";
import styles from "./LoginForm.module.css";

const messages: Record<LoginFailure, string> = {
  empty: "鍵を入力してください。",
  malformed: "形式が違うようです。鍵の発行画面に表示された値を、そのまま貼り付けてください。",
  rejected: "鍵を確認できませんでした。接続情報をもう一度入力してください。",
  offline: "通信できませんでした。接続を確認して、もう一度お試しください。",
};

// `onLogin` resolves with the reason it failed, or null once the session exists.
export function LoginForm({ onLogin }: { onLogin: (key: string) => Promise<LoginFailure | null> }) {
  const [failure, setFailure] = useState<LoginFailure | null>(null);
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const key = new FormData(event.currentTarget).get("key");
    setPending(true);
    setFailure(await onLogin(typeof key === "string" ? key : ""));
    setPending(false);
  }

  return (
    <section className={styles.panel} aria-labelledby="login-title">
      <span className={styles.mark}>
        <Icon name="swap" size={26} />
      </span>
      <h1 id="login-title" className={styles.title}>
        ログイン
      </h1>
      <p className={styles.lead}>
        登録時に発行された鍵でログインすると、商品と動画を30分間閲覧できます。
      </p>
      <form className={styles.form} onSubmit={(event) => void submit(event)} noValidate>
        <Field name="key" invalid={failure ? true : undefined} className={styles.field}>
          <FieldLabel className={styles.label}>ChatGPT用の接続URL または Muse用の鍵</FieldLabel>
          <PasswordInput autoComplete="off" onValueChange={() => setFailure(null)}>
            <div className={styles.control}>
              <PasswordInputControl
                className={styles.input}
                autoCapitalize="off"
                autoCorrect="off"
                spellCheck={false}
                enterKeyHint="go"
              />
              <PasswordInputToggle className={styles.toggle} aria-label="鍵を表示">
                {(state) => <Icon name={state.visible ? "eyeOff" : "eye"} />}
              </PasswordInputToggle>
            </div>
          </PasswordInput>
          <FieldDescription className={styles.hint}>
            鍵はこの端末に保存されません。
          </FieldDescription>
          {failure ? (
            <FieldError match className={styles.error}>
              {messages[failure]}
            </FieldError>
          ) : null}
        </Field>
        <Button type="submit" size="l" block disabled={pending} focusableWhenDisabled>
          {pending ? "確認しています…" : "ログイン"}
        </Button>
      </form>
      <p className={styles.footer}>
        初めての方は<a href="/guide">使い方ガイド</a>へ
      </p>
    </section>
  );
}
