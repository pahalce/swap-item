import { RequestError } from "../web/request-error.ts";
import { streamVideo, uploadVideo } from "./edge/video.ts";
import { photoKey } from "./edge/media-keys.ts";
import { handleApi, handleMcp, specification } from "./adapters/inbound/tools.ts";
import { guidePage } from "./adapters/inbound/guide.ts";
import {
  watchPage,
  capturePage,
  catalogPage,
  reportPanel,
  inventoryPage,
} from "./adapters/inbound/catalog.ts";
import { screenSource } from "./adapters/inbound/screens.ts";
import type { ScreenSource } from "../web/contract.ts";
import { respondInput } from "./modules/exchange/domain.ts";
import { errorMessages } from "./adapters/inbound/messages.ts";
import { deckInput, swipeInput } from "./modules/discovery/domain.ts";
import { safeParse } from "valibot";
import { services } from "./composition.ts";
import { loginPage } from "./adapters/inbound/account.ts";
import { auth } from "./edge/auth.ts";
import { challenge, oauth, tokenOwner } from "./edge/oauth.ts";
import { protect, sameOrigin } from "./edge/guard.ts";
import { viewer } from "./edge/session.ts";
import type { Context } from "hono";
import { Hono } from "hono";

type Screens = (
  request: Request,
  context: { source: ScreenSource; nonce: string },
) => Promise<Response> | Response;

function returnPathKeepingOffer(c: Context) {
  const item = c.req.path === "/items/swipe" ? c.req.query("item") : undefined;
  return item ? `${c.req.path}?${new URLSearchParams({ item })}` : c.req.path;
}
async function pagesOf(c: Context<{ Bindings: Env }>) {
  const owner = await viewer(c);
  return owner && services(c.env.DB, c.env.PHOTOS).itemPages(owner);
}
function unauthorized(c: Context<{ Bindings: Env }>, missing: boolean) {
  const guide = new URL("/guide", c.req.url).href;
  const reason = missing ? "まだ接続されていません。" : "接続の期限が切れたか、解除されています。";
  const message = `${reason}AIの設定でMCPサーバーのURLに ${new URL("/mcp", c.req.url).href} を指定し、認証にOAuthを選んで接続してください。手順: ${guide}`;
  c.header(
    "WWW-Authenticate",
    ['Bearer realm="swap-item"', ...(missing ? [] : ['error="invalid_token"']), challenge(c)].join(
      ", ",
    ),
  );
  if (c.req.param("operation")) {
    return c.json({ error: message, guide }, 401);
  }
  return c.json(
    { jsonrpc: "2.0", error: { code: -32_001, message, data: { guide } }, id: null },
    401,
  );
}

async function keepingReasonInLogs<T>(loading: Promise<T>) {
  try {
    return await loading;
  } catch (error) {
    console.error(error);
    throw new RequestError("offline");
  }
}

function finishingEvenIfClientLeaves<T>(c: Context, work: Promise<T>) {
  c.executionCtx.waitUntil(work);
  return work;
}

function listsEntityTag(ifNoneMatch: string | undefined, entityTag: string) {
  return Boolean(
    ifNoneMatch?.split(",").some((listed) => listed.trim().replace(/^W\//u, "") === entityTag),
  );
}

export function createApp(screens: Screens) {
  const app = new Hono<{ Bindings: Env }>();

  app.get("/health", async (c) => {
    c.header("Cache-Control", "no-store");
    try {
      await services(c.env.DB, c.env.PHOTOS).healthy();
      return c.json({ status: "ok", database: "ok" });
    } catch (error) {
      console.error("D1 health check failed", error);
    }
    return c.json({ status: "unavailable", database: "error" }, 503);
  });

  app.route("/", auth);
  app.route("/", oauth);

  app.get("/", (c) => c.redirect("/guide"));
  app.get("/guide", async (c) => {
    const nonce = crypto.randomUUID();
    protect(c, nonce, true);
    const pages = await pagesOf(c);
    const reader = pages && { unanswered: await pages.proposals.unanswered() };
    return c.html(guidePage(new URL(c.req.url).origin, nonce, reader));
  });
  app.get("/analysis-video/:token", async (c) => {
    const video = await services(c.env.DB, c.env.PHOTOS).analysisVideo(c.req.param("token"));
    if (!video) {
      return c.body(null, 404);
    }
    const response = await streamVideo(c.env.PHOTOS, video.id, c.req.header("Range"));
    if (response.ok && c.req.method === "GET") {
      await video.markViewed();
    }
    return response;
  });

  app.on(["GET", "POST"], "/capture/:token", async (c) => {
    const nonce = crypto.randomUUID();
    protect(c, nonce, true);
    c.header("Referrer-Policy", "strict-origin");
    c.header("Permissions-Policy", "camera=(self), geolocation=(), microphone=(self)");
    if (c.req.method === "POST" && !sameOrigin(c)) {
      return c.body(null, 403);
    }
    const upload = await services(c.env.DB, c.env.PHOTOS).captureUpload(c.req.param("token"));
    if (!upload.ok) {
      if (upload.error === "capture_unavailable") {
        return c.text("このリンクは使えません。チャットでもう一度リンクをもらってください。", 410);
      }
      const error = "撮影済みです。チャットに戻って「撮影したよ」と送ってください。";
      return c.req.method === "POST" ? c.json({ error }, 410) : c.text(error, 410);
    }
    if (c.req.method !== "POST") {
      return c.html(capturePage(nonce));
    }
    const storedOrDiscarded = uploadVideo(c.env.PHOTOS, c.req.raw, upload.value.attach);
    c.executionCtx.waitUntil(storedOrDiscarded);
    return storedOrDiscarded;
  });

  const paths = ["/items", "/items/mine", "/items/watch/:id"];
  app.use("/items/*", async (c: Context, next) => {
    protect(c, "", true);
    if (c.req.method === "POST" && !sameOrigin(c)) {
      return c.body(null, 403);
    }
    await next();
  });

  app.get("/items/report", async (c) => {
    const pages = await pagesOf(c);
    if (!pages) {
      return c.body(null, 401);
    }
    return c.html(reportPanel(await pages.report()));
  });

  app.get("/items/videos/:id", async (c) => {
    const pages = await pagesOf(c);
    const id = c.req.param("id");
    if (!pages || !(await pages.viewableVideo(id))) {
      return c.body(null, 404);
    }
    return streamVideo(c.env.PHOTOS, id, c.req.header("range"));
  });

  const photoCacheSeconds = 5 * 60;
  function keepOnViewersDevice(c: Context, entityTag: string) {
    c.header("ETag", entityTag);
    c.header("Cache-Control", `private, max-age=${photoCacheSeconds}`);
    c.header("Vary", "Cookie");
    c.header("X-Content-Type-Options", "nosniff");
    c.header("Cross-Origin-Resource-Policy", "same-origin");
  }
  app.get("/items/photos/:id", async (c) => {
    const pages = await pagesOf(c);
    const id = c.req.param("id");
    if (!pages || !(await pages.viewablePhoto(id))) {
      return c.body(null, 404);
    }
    const writtenOnceTag = `"${id}"`;
    if (listsEntityTag(c.req.header("If-None-Match"), writtenOnceTag)) {
      keepOnViewersDevice(c, writtenOnceTag);
      return c.body(null, 304);
    }
    const photo = await c.env.PHOTOS.get(photoKey(id));
    if (!photo) {
      return c.body(null, 404);
    }
    keepOnViewersDevice(c, writtenOnceTag);
    c.header("Content-Type", photo.httpMetadata?.contentType ?? "application/octet-stream");
    return c.body(photo.body);
  });

  app.get("/items/swipe/deck", async (c) => {
    const pages = await pagesOf(c);
    if (!pages) {
      return c.body(null, 401);
    }
    const input = safeParse(deckInput, { itemId: c.req.query("item") });
    const deck = input.success ? await pages.deck(input.output) : null;
    return deck?.ok ? c.json(deck.value) : c.json({ error: errorMessages.item_not_offered }, 404);
  });

  app.on("POST", ["/items/swipe/decisions", "/items/swipe/undo"], async (c) => {
    const pages = await pagesOf(c);
    if (!pages) {
      return c.body(null, 401);
    }
    const input = safeParse(swipeInput, await c.req.json().catch(() => null));
    if (!input.success) {
      return c.body(null, 400);
    }
    const result = c.req.path.endsWith("/undo")
      ? await pages.undo(input.output)
      : await finishingEvenIfClientLeaves(c, pages.decide(input.output));
    if (result.ok) {
      return c.json(result.value);
    }
    const ownItemMissing = result.error === "item_not_offered";
    return c.json({ error: errorMessages[result.error] }, ownItemMissing ? 404 : 409);
  });

  app.post("/items/swipe/reset", async (c) => {
    const pages = await pagesOf(c);
    if (!pages) {
      return c.body(null, 401);
    }
    await pages.forgetPasses();
    return c.body(null, 204);
  });

  app.post("/items/proposals/:proposal/answer", async (c) => {
    const proposalId = c.req.param("proposal");
    const page = "/items/proposals/" + encodeURIComponent(proposalId);
    const pages = await pagesOf(c);
    if (!pages) {
      return c.req.header("Accept") === "application/json"
        ? c.body(null, 401)
        : c.redirect(page, 303);
    }
    const { decision } = await c.req.parseBody();
    const input = safeParse(respondInput, { proposalId, decision });
    if (!input.success) {
      return c.body(null, 400);
    }
    await pages.proposals.respond(input.output);
    if (c.req.header("Accept") === "application/json") {
      return c.json(await screenSource(pages).matches());
    }
    return c.redirect(page, 303);
  });

  app.get("/items/proposals.json", async (c) => {
    const pages = await pagesOf(c);
    return pages ? c.json(await screenSource(pages).matches()) : c.body(null, 401);
  });
  app.get("/items/swipe.json", async (c) => {
    const pages = await pagesOf(c);
    return pages ? c.json(await screenSource(pages).swipe(c.req.query("item"))) : c.body(null, 401);
  });

  app.on("GET", ["/items/swipe", "/items/proposals", "/items/proposals/:proposal"], async (c) => {
    const pages = await pagesOf(c);
    if (!pages) {
      return c.html(loginPage(returnPathKeepingOffer(c)));
    }
    const nonce = crypto.randomUUID();
    protect(c, nonce, true, true);
    const { matches, swipe } = screenSource(pages);
    const proposal = c.req.param("proposal");
    const found = proposal ? keepingReasonInLogs(matches()) : null;
    const known = await found?.catch(() => null);
    const missing = known && !known.offers.some(({ id }) => id === proposal);
    const source: ScreenSource = {
      matches: () => found ?? keepingReasonInLogs(matches()),
      swipe: (item) => keepingReasonInLogs(swipe(item)),
    };
    const { status, headers, body } = await screens(c.req.raw, { source, nonce });
    return new Response(body, {
      status: missing ? 404 : status,
      headers: [...headers, ...c.res.headers],
    });
  });

  app.on("GET", paths, async (c) => {
    const pages = await pagesOf(c);
    if (!pages) {
      return c.html(loginPage(returnPathKeepingOffer(c)));
    }
    const videoId = c.req.param("id");
    if (videoId) {
      const [video, unanswered] = await Promise.all([
        pages.viewableVideo(videoId),
        pages.proposals.unanswered(),
      ]);
      if (!video) {
        return c.text("この動画は閲覧できません。", 404);
      }
      return c.html(watchPage(videoId, video.photo, unanswered));
    }
    if (c.req.path === "/items/mine") {
      const nonce = crypto.randomUUID();
      protect(c, nonce, true);
      const [items, report] = await Promise.all([pages.mine(), pages.report()]);
      return c.html(inventoryPage(items, nonce, report, report?.unanswered ?? 0));
    }
    const query = c.req.query("q")?.trim().slice(0, 200) ?? "";
    const offset = Number(c.req.query("offset") ?? 0);
    if (!Number.isSafeInteger(offset) || offset < 0 || offset > 1_000_000) {
      return c.body(null, 400);
    }
    const limit = 12;
    const [rows, unanswered] = await Promise.all([
      pages.browse(query, offset, limit),
      pages.proposals.unanswered(),
    ]);
    return c.html(catalogPage(rows, { query, offset, limit }, unanswered));
  });

  app.get("/openapi.json", (c) => c.json(specification(new URL(c.req.url).origin)));
  app.on(["GET", "DELETE"], "/mcp", (c) => {
    const looksForSignIn = !c.req.header("Authorization");
    if (looksForSignIn) {
      return unauthorized(c, true);
    }
    c.header("Allow", "POST");
    c.header("Cache-Control", "no-store");
    return c.body(null, 405);
  });
  app.on("POST", ["/mcp", "/api/:operation"], async (c) => {
    c.header("Cache-Control", "no-store");
    if (!sameOrigin(c)) {
      return c.body(null, 403);
    }
    const token = c.req.header("Authorization")?.match(/^Bearer (\S+)$/iu)?.[1];
    const owner = token ? await tokenOwner(c, token) : null;
    if (!owner) {
      return unauthorized(c, !c.req.header("Authorization"));
    }
    const actions = {
      ...services(c.env.DB, c.env.PHOTOS).agent(owner),
      origin: new URL(c.req.url).origin,
    };
    const operation = c.req.param("operation");
    const response = await finishingEvenIfClientLeaves(
      c,
      operation ? handleApi(operation, c.req.raw, actions) : handleMcp(c.req.raw, actions),
    );
    response.headers.set("Cache-Control", "no-store");
    return response;
  });

  return Object.assign(app, {
    async scheduled(
      _event: ScheduledController,
      env: { DB: D1Database; PHOTOS: Pick<R2Bucket, "delete"> },
    ) {
      await services(env.DB, env.PHOTOS).cleanup();
    },
  });
}
