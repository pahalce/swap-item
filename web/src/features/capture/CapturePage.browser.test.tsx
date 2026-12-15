import { describe, expect, it, vi } from "vite-plus/test";
import type { Api } from "@/data/api.tsx";
import { err, ok } from "@/shared/lib/result.ts";
import { fakeApi, renderAt } from "@/testing/render.tsx";
import type { Camera } from "./camera.ts";
import { CapturePage } from "./CapturePage.tsx";

type Upload = Api["capture"]["upload"];
type LinkState = Api["capture"]["linkState"];

const recorded = new Blob(["recorded"], { type: "video/mp4" });

// A camera that needs no device: recording hands over `clip` when it is stopped.
function fakeCamera(clip: Blob = recorded) {
  const close = vi.fn<() => void>();
  let finish: (() => void) | null = null;
  const camera: Camera = {
    open: () =>
      Promise.resolve({
        stream: new MediaStream(),
        start(onClip) {
          finish = () => onClip(clip);
          return true;
        },
        stop: () => finish?.(),
        close,
      }),
  };
  return { camera, close };
}
const noCamera: Camera = { open: () => Promise.resolve(null) };

function open({
  camera = fakeCamera().camera,
  upload = () => Promise.resolve(ok(null)),
  linkState = () => Promise.resolve("ready"),
  leave = () => {},
}: { camera?: Camera; upload?: Upload; linkState?: LinkState; leave?: () => void } = {}) {
  return renderAt(
    "/capture/token-1",
    fakeApi({ capture: { linkState, upload } }),
    <CapturePage token="token-1" camera={camera} leave={leave} />,
  );
}

async function record(screen: Awaited<ReturnType<typeof open>>["screen"]) {
  await screen.getByRole("button", { name: "撮影を開始" }).click();
  await screen.getByRole("button", { name: "停止" }).click();
}

describe("商品の撮影", () => {
  it("カメラが使える時、撮影を開始して停止すると確認画面でカメラが切られること", async () => {
    // Arrange
    const { camera, close } = fakeCamera();
    const { screen } = await open({ camera });

    // Act
    await screen.getByRole("button", { name: "撮影を開始" }).click();
    await expect.element(screen.getByRole("progressbar", { name: "録画時間" })).toBeVisible();
    await screen.getByRole("button", { name: "停止" }).click();

    // Assert
    await expect
      .element(screen.getByRole("heading", { name: "この動画で送りますか？" }))
      .toBeVisible();
    await expect.element(screen.getByLabelText("撮影した動画")).toHaveAttribute("controls");
    expect(close).toHaveBeenCalled();
  });

  it("確認画面で送るを押した時、撮った動画がそのリンク宛に送られ完了が表示されること", async () => {
    // Arrange
    const upload = vi.fn<Upload>().mockResolvedValue(ok(null));
    const { screen } = await open({ upload });
    await record(screen);

    // Act
    await screen.getByRole("button", { name: "送る" }).click();

    // Assert
    await expect.element(screen.getByRole("heading", { name: "撮影できました" })).toBeVisible();
    expect(upload).toHaveBeenCalledExactlyOnceWith("token-1", recorded, expect.any(Function));
  });

  it("送信の途中である時、進み具合が表示され二重に送れないこと", async () => {
    // Arrange
    const sending = Promise.withResolvers<Awaited<ReturnType<Upload>>>();
    const upload = vi.fn<Upload>((_token, _clip, onProgress) => {
      onProgress(0.42);
      return sending.promise;
    });
    const { screen } = await open({ upload });
    await record(screen);

    // Act
    await screen.getByRole("button", { name: "送る" }).click();

    // Assert
    await expect.element(screen.getByRole("status")).toHaveTextContent("送信中… 42%");
    await expect.element(screen.getByRole("button", { name: "送信しています…" })).toBeDisabled();
    await expect.element(screen.getByRole("button", { name: "撮り直す" })).toBeDisabled();
    sending.resolve(ok(null));
    await expect.element(screen.getByRole("heading", { name: "撮影できました" })).toBeVisible();
  });

  it("送信が完了した時、しばらくして自動でチャットに戻ること", async () => {
    // Arrange
    const leave = vi.fn<() => void>();
    const { screen } = await open({ leave });
    await record(screen);

    // Act
    await screen.getByRole("button", { name: "送る" }).click();

    // Assert
    await expect.poll(() => leave, { timeout: 4000 }).toHaveBeenCalled();
  });

  it("確認画面で撮り直すを押した時、もう一度撮影できる状態に戻ること", async () => {
    // Arrange
    const { screen } = await open();
    await record(screen);

    // Act
    await screen.getByRole("button", { name: "撮り直す" }).click();

    // Assert
    await expect.element(screen.getByRole("button", { name: "撮影を開始" })).toBeVisible();
  });

  it.for([
    {
      name: "通信に失敗した",
      upload: () => Promise.reject(new Error("offline")),
      message: "送れませんでした。通信状況を確認して、もう一度お試しください。",
    },
    {
      name: "サーバーが理由つきで動画を断った",
      upload: () =>
        Promise.resolve(err({ reason: "rejected" as const, message: "対応していない形式です" })),
      message: "対応していない形式です",
    },
  ])("$name 時、理由が表示されもう一度送れること", async ({ upload, message }) => {
    // Arrange
    const send = vi.fn<Upload>().mockImplementationOnce(upload).mockResolvedValue(ok(null));
    const { screen } = await open({ upload: send });
    await record(screen);

    // Act
    await screen.getByRole("button", { name: "送る" }).click();

    // Assert
    await expect.element(screen.getByRole("alert").getByText(message)).toBeVisible();
    await screen.getByRole("button", { name: "送る" }).click();
    await expect.element(screen.getByRole("heading", { name: "撮影できました" })).toBeVisible();
  });

  it("送信中にリンクが使用済みになっていた時、撮影済みと表示されること", async () => {
    // Arrange
    const { screen } = await open({ upload: () => Promise.resolve(err({ reason: "uploaded" })) });
    await record(screen);

    // Act
    await screen.getByRole("button", { name: "送る" }).click();

    // Assert
    await expect.element(screen.getByRole("heading", { name: "撮影済みです" })).toBeVisible();
  });

  it("何も記録されなかった時、送るボタンが出ず撮り直しだけができること", async () => {
    // Arrange
    const { screen } = await open({ camera: fakeCamera(new Blob([])).camera });

    // Act
    await record(screen);

    // Assert
    await expect.element(screen.getByRole("alert")).toBeVisible();
    await expect.element(screen.getByRole("button", { name: "撮り直す" })).toBeVisible();
    await expect.element(screen.getByRole("button", { name: "送る" })).not.toBeInTheDocument();
  });
});

describe("カメラが使えない端末", () => {
  it("カメラを開けなかった時、端末のカメラで撮った動画ファイルを選ぶと確認画面になること", async () => {
    // Arrange
    const upload = vi.fn<Upload>().mockResolvedValue(ok(null));
    const { screen } = await open({ camera: noCamera, upload });
    const file = new File(["from the camera app"], "clip.mov", { type: "video/quicktime" });
    await expect.element(screen.getByRole("button", { name: "端末のカメラで撮る" })).toBeVisible();

    // Act
    await screen.getByLabelText("動画ファイル").upload(file);
    await screen.getByRole("button", { name: "送る" }).click();

    // Assert
    await expect.element(screen.getByRole("heading", { name: "撮影できました" })).toBeVisible();
    expect(upload.mock.lastCall?.[1]).toMatchObject({ name: "clip.mov", type: "video/quicktime" });
  });
});

describe("撮影リンクの状態", () => {
  it("撮影済みのリンクを開いた時、カメラを起動せず撮影済みと表示されること", async () => {
    // Arrange
    const camera = { open: vi.fn<Camera["open"]>() };
    const leave = vi.fn<() => void>();

    // Act
    const { screen } = await open({ camera, leave, linkState: () => Promise.resolve("uploaded") });

    // Assert
    await expect.element(screen.getByRole("heading", { name: "撮影済みです" })).toBeVisible();
    await screen.getByRole("button", { name: "チャットに戻る" }).click();
    expect(leave).toHaveBeenCalledOnce();
    expect(camera.open).not.toHaveBeenCalled();
  });

  it("期限切れのリンクを開いた時、リンクをもらい直すよう案内されること", async () => {
    // Act
    const { screen } = await open({ linkState: () => Promise.resolve("unavailable") });

    // Assert
    await expect
      .element(screen.getByRole("heading", { name: "このリンクは使えません" }))
      .toBeVisible();
    await expect
      .element(screen.getByText(/チャットでもう一度リンクをもらってください/u))
      .toBeVisible();
  });

  it("リンクの確認に失敗した時、もう一度確認すると撮影できること", async () => {
    // Arrange
    const linkState = vi
      .fn<LinkState>()
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValue("ready");
    const { screen } = await open({ linkState });

    // Act
    await screen.getByRole("button", { name: "もう一度確認する" }).click();

    // Assert
    await expect.element(screen.getByRole("button", { name: "撮影を開始" })).toBeVisible();
  });
});
