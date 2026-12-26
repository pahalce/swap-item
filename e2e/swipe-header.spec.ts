import { matchesAndLikes, test } from "./world.ts";

for (const width of [320, 360, 375, 390]) {
  test.describe(`幅${width}pxのスマホ`, () => {
    test.use({ viewport: { width, height: 667 }, isMobile: true });

    for (const { condition, counts } of [
      { condition: "未決のマッチが1件ある", counts: { unanswered: 1, likes: 0 } },
      {
        condition: "未決のマッチと「ほしい」がどちらも2桁の",
        counts: { unanswered: 88, likes: 38 },
      },
    ]) {
      test(`${condition}時、ナビと「ほしい」の件数が画面に収まり、44px以上の高さで押せること`, async ({
        world,
        swipe,
      }) => {
        await world.login();
        await matchesAndLikes(world, counts);

        await swipe.open();

        await swipe.expectWholeHeader(counts);
      });
    }
  });
}
