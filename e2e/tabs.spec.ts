import type { Page } from "@playwright/test";
import { expect, me, test } from "./world.ts";

test.use({ launchOptions: { ignoreDefaultArgs: ["--hide-scrollbars"] } });

const placesOf = (page: Page) =>
  page.evaluate(async () => {
    await document.fonts.ready;
    const range = document.createRange();
    const links = [...document.querySelectorAll("header a")].filter(
      (link) => link.getBoundingClientRect().width > 0,
    );
    const title = document.querySelector("main h1")?.getBoundingClientRect();
    return {
      links: links.map((link) => {
        range.selectNodeContents(link);
        const shown = link.getAttribute("href") === "/account" ? link.querySelector("svg") : range;
        return [link.getAttribute("href"), Math.round(shown?.getBoundingClientRect().left ?? 0)];
      }),
      title: [Math.round(title?.left ?? 0), Math.round(title?.top ?? 0)],
    };
  });

for (const width of [340, 402, 850, 1280]) {
  test(`幅が${width}pxの時、どのタブに切り替えても、メニューと見出しの位置が動かないこと`, async ({
    page,
    world,
  }) => {
    await page.setViewportSize({ width, height: 700 });
    await world.login();
    const book = await world.item({ title: "文庫本" });
    const kettle = await world.item({ title: "ケトル", owner: "b" });
    for (let other = 0; other < 4; other++) {
      await world.item({ title: `品${other}`, owner: "c" });
    }
    await world.proposal([
      { owner: me, give: book, receive: kettle },
      { owner: "b", give: kettle, receive: book },
    ]);
    const placesOn = async (path: string) => {
      await page.goto(world.origin + path);
      await page.waitForLoadState("networkidle");
      return placesOf(page);
    };

    const matches = await placesOn("/items/proposals");

    expect(await placesOn("/items")).toEqual(matches);
    expect(await placesOn("/items/mine")).toEqual(matches);
    const swipe = await placesOn("/items/swipe");
    expect(matches.links).toEqual(expect.arrayContaining(swipe.links));
  });
}
