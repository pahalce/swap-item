// A stand-in for the Worker, for tests of the whole app: an `Http` that keeps a session
// and answers the paths in `webPaths` from memory.
import { parse } from "valibot";
import { loginInput, webPaths } from "../../../src/adapters/inbound/web.ts";
import type { CatalogItem, OwnItem } from "@/domain/item.ts";
import type { Http } from "@/shared/infrastructure/http.ts";

const json = (body: unknown, status = 200) => Response.json(body, { status });
const empty = (status: number) => new Response(null, { status });

export function fakeServer({
  key,
  signedIn = false,
  catalog = [],
  inventory = [],
  videos = {},
}: {
  // The only key that signs in.
  key: string;
  signedIn?: boolean;
  catalog?: Array<CatalogItem>;
  inventory?: Array<OwnItem>;
  // Item id to video URL, for the watch page.
  videos?: Record<string, string>;
}) {
  const state = { signedIn };

  const http: Http = async (path, init) => {
    const url = new URL(path, "http://app.test");
    const route = `${init?.method ?? "GET"} ${url.pathname}`;
    if (route === `GET ${webPaths.session}`) {
      return json({ signedIn: state.signedIn });
    }
    if (route === `POST ${webPaths.login}`) {
      state.signedIn = parse(loginInput, JSON.parse(String(init?.body))).key === key;
      return empty(state.signedIn ? 204 : 401);
    }
    if (route === `POST ${webPaths.logout}`) {
      state.signedIn = false;
      return empty(204);
    }
    if (!state.signedIn) {
      return empty(401);
    }
    if (route === `GET ${webPaths.catalog}`) {
      const query = url.searchParams.get("q") ?? "";
      const items = catalog.filter((item) => (item.description ?? "").includes(query));
      return json({ items, offset: 0, limit: 12, hasNext: false });
    }
    if (route === `GET ${webPaths.inventory}`) {
      return json({ items: inventory });
    }
    if (route === `GET ${webPaths.report}`) {
      return json({ report: null });
    }
    const watched = Object.entries(videos).find(([id]) => route === `GET ${webPaths.watch(id)}`);
    return watched ? json({ video: watched[1] }) : empty(404);
  };

  return {
    http,
    // Ends the session the way the Worker does when the cookie expires.
    expire() {
      state.signedIn = false;
    },
  };
}
