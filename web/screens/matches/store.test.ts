import { describe, expect, it, vi } from "vite-plus/test";
import type { MatchesData } from "../../contract.ts";
import { offer } from "./fixture.ts";
import { createMatchesStore } from "./store.ts";

const data = (...ids: ReadonlyArray<string>): MatchesData => ({
  offers: ids.map((id) => offer(id)),
  stock: "ready",
});
const idsIn = (shown: MatchesData | null) => shown?.offers.map(({ id }) => id);

describe("マッチの情報の保管", () => {
  it("先に頼んだ応答が後から届いた時、新しい応答を上書きしないこと", async () => {
    const older = Promise.withResolvers<MatchesData>();
    const load = vi
      .fn<() => Promise<MatchesData>>()
      .mockReturnValueOnce(older.promise)
      .mockResolvedValueOnce(data("新しい"));
    const store = createMatchesStore({ load, answer: vi.fn() });

    const slow = store.load();
    await store.load();
    older.resolve(data("古い"));

    expect(idsIn(await slow)).toEqual(["新しい"]);
    expect(idsIn(store.latest())).toEqual(["新しい"]);
  });

  it("届いた時に操作中だった時、表示を変えないこと", async () => {
    const store = createMatchesStore({ load: async () => data("a"), answer: vi.fn() });
    const changed = vi.fn();
    store.subscribe(changed);

    await store.load(() => false);

    expect(store.latest()).toBeNull();
    expect(changed).not.toHaveBeenCalled();
  });

  it("同じ内容が届いた時、画面を描き直させないこと", async () => {
    const store = createMatchesStore({ load: async () => data("a"), answer: vi.fn() });
    await store.load();
    const changed = vi.fn();
    store.subscribe(changed);

    await store.load();

    expect(changed).not.toHaveBeenCalled();
  });

  it("返事をした時、表示すると決めるまで画面を変えず、その前に頼んだ応答で戻らないこと", async () => {
    const before = Promise.withResolvers<MatchesData>();
    const answered = { ...data(), offers: [offer("a", { decision: "approve", approvals: 1 })] };
    const store = createMatchesStore({
      load: () => before.promise,
      answer: async () => answered,
    });
    const asking = store.load();

    const { show } = await store.answer("a", "approve");
    const beforeShowing = store.latest();
    show();
    before.resolve(data("a"));
    await asking;

    expect(beforeShowing).toBeNull();
    expect(store.latest()).toEqual(answered);
  });
});
