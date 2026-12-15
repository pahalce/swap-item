import { describe, expect, it, vi } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";
import "@/shared/ui/global.css";
import type { LoginFailure } from "./action.ts";
import { LoginForm } from "./LoginForm.tsx";

const label = "ChatGPT用の接続URL または Muse用の鍵";

describe("ログインフォーム", () => {
  it("鍵を入力してログインを押した時、入力した鍵でログインが試みられること", async () => {
    // Arrange
    const onLogin = vi.fn<(key: string) => Promise<LoginFailure | null>>().mockResolvedValue(null);
    const screen = await render(<LoginForm onLogin={onLogin} />);

    // Act
    await screen.getByLabelText(label).fill("a".repeat(64));
    await screen.getByRole("button", { name: "ログイン" }).click();

    // Assert
    expect(onLogin).toHaveBeenCalledExactlyOnceWith("a".repeat(64));
  });

  it("鍵を入力してEnterを押した時、ボタンを押さなくてもログインが試みられること", async () => {
    // Arrange
    const onLogin = vi.fn<(key: string) => Promise<LoginFailure | null>>().mockResolvedValue(null);
    const screen = await render(<LoginForm onLogin={onLogin} />);

    // Act
    await screen.getByLabelText(label).fill("b".repeat(64));
    await userEvent.keyboard("{Enter}");

    // Assert
    expect(onLogin).toHaveBeenCalledExactlyOnceWith("b".repeat(64));
  });

  it.each([
    ["rejected", "鍵を確認できませんでした。接続情報をもう一度入力してください。"],
    ["malformed", "形式が違うようです。鍵の発行画面に表示された値を、そのまま貼り付けてください。"],
    ["empty", "鍵を入力してください。"],
    ["offline", "通信できませんでした。接続を確認して、もう一度お試しください。"],
  ] as const)(
    "ログインが %s で失敗した時、理由が入力欄の説明として表示されること",
    async (failure, message) => {
      // Arrange
      const screen = await render(<LoginForm onLogin={() => Promise.resolve(failure)} />);

      // Act
      await screen.getByRole("button", { name: "ログイン" }).click();

      // Assert
      await expect.element(screen.getByText(message)).toBeVisible();
      await expect
        .element(screen.getByLabelText(label))
        .toHaveAccessibleDescription(expect.stringContaining(message));
      await expect.element(screen.getByLabelText(label)).toHaveAttribute("aria-invalid", "true");
    },
  );

  it("失敗の表示が出ている状態で入力し直した時、表示が消えること", async () => {
    // Arrange
    const screen = await render(<LoginForm onLogin={() => Promise.resolve("rejected")} />);
    await screen.getByRole("button", { name: "ログイン" }).click();
    await expect.element(screen.getByText(/鍵を確認できませんでした/u)).toBeVisible();

    // Act
    await screen.getByLabelText(label).fill("c");

    // Assert
    await expect.element(screen.getByText(/鍵を確認できませんでした/u)).not.toBeInTheDocument();
  });

  it("鍵の確認中の時、ボタンが確認中の表示になり重ねて送信されないこと", async () => {
    // Arrange
    const pending = Promise.withResolvers<LoginFailure | null>();
    const onLogin = vi.fn(() => pending.promise);
    const screen = await render(<LoginForm onLogin={onLogin} />);

    // Act
    await screen.getByRole("button", { name: "ログイン" }).click();
    const busy = screen.getByRole("button", { name: "確認しています…" });
    await busy.click({ force: true });

    // Assert
    await expect.element(busy).toHaveAttribute("aria-disabled", "true");
    expect(onLogin).toHaveBeenCalledTimes(1);
    pending.resolve(null);
    await expect.element(screen.getByRole("button", { name: "ログイン" })).toBeVisible();
  });

  it("鍵を表示するボタンを押した時、伏せ字の入力が読める文字に切り替わること", async () => {
    // Arrange
    const screen = await render(<LoginForm onLogin={() => Promise.resolve(null)} />);
    const input = screen.getByLabelText(label);
    await input.fill("secret");

    // Act
    await screen.getByRole("button", { name: "鍵を表示" }).click();

    // Assert
    await expect.element(input).toHaveAttribute("type", "text");
  });
});
