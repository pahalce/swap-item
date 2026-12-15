import { parse } from "valibot";
import {
  catalogPage,
  inventory,
  reportState,
  watchState,
  webPaths,
} from "../../../src/adapters/inbound/web.ts";
import type { CatalogPage } from "../../../src/adapters/inbound/web.ts";
import type { OwnItem } from "@/domain/item.ts";
import type { MatchingReport } from "@/domain/report.ts";
import type { Http } from "@/shared/infrastructure/http.ts";
import { err, ok } from "@/shared/lib/result.ts";
import type { Result } from "@/shared/lib/result.ts";

export type ItemsApi = ReturnType<typeof itemsApi>;

// Responses are parsed with the schemas the Worker builds them from. A response that
// is neither success nor an expected status throws, so the caller's retry handles it.
export function itemsApi(http: Http) {
  async function read(path: string) {
    const response = await http(path, { headers: { accept: "application/json" } });
    if (response.status === 401) {
      return err("unauthorized");
    }
    if (response.status === 404) {
      return err("not_found");
    }
    if (!response.ok) {
      throw new Error(`GET ${path} responded ${response.status}`);
    }
    return ok(await response.json());
  }
  return {
    async catalog(query: string, offset: number): Promise<Result<CatalogPage, "unauthorized">> {
      const search = new URLSearchParams({ q: query, offset: String(offset) });
      const body = await read(`${webPaths.catalog}?${search}`);
      if (!body.ok) {
        return err("unauthorized");
      }
      return ok(parse(catalogPage, body.value));
    },
    async inventory(): Promise<Result<Array<OwnItem>, "unauthorized">> {
      const body = await read(webPaths.inventory);
      if (!body.ok) {
        return err("unauthorized");
      }
      return ok(parse(inventory, body.value).items);
    },
    async report(): Promise<Result<MatchingReport, "unauthorized">> {
      const body = await read(webPaths.report);
      if (!body.ok) {
        return err("unauthorized");
      }
      return ok(parse(reportState, body.value).report);
    },
    // The video of an item the viewer is offered, or owns, or that is public.
    async watch(id: string): Promise<Result<string, "unauthorized" | "not_found">> {
      const body = await read(webPaths.watch(id));
      if (!body.ok) {
        return body;
      }
      return ok(parse(watchState, body.value).video);
    },
  };
}
