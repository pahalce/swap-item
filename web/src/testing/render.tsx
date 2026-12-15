// Helpers for the UI tests (`*.browser.test.tsx`): an `Api` that answers from memory,
// and a renderer that gives a feature the providers the app gives it.
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { parse } from "valibot";
import type { InferInput } from "valibot";
import { render } from "vitest-browser-react";
import { Router } from "wouter";
import { memoryLocation } from "wouter/memory-location";
import { catalogPage, inventory } from "../../../src/adapters/inbound/web.ts";
import { ApiProvider } from "@/data/api.tsx";
import type { Api } from "@/data/api.tsx";
import type { CatalogItem, OwnItem } from "@/domain/item.ts";
import { ok } from "@/shared/lib/result.ts";
import "@/shared/ui/global.css";

const unused = (name: string) => () =>
  Promise.reject(new Error(`${name} is not set up in this test`));

// Every call fails until a test says what it returns, so a screen cannot pass by
// reading something the test did not arrange.
export function fakeApi(parts: {
  items?: Partial<Api["items"]>;
  session?: Partial<Api["session"]>;
  capture?: Partial<Api["capture"]>;
}): Api {
  return {
    items: {
      catalog: unused("items.catalog"),
      inventory: unused("items.inventory"),
      report: unused("items.report"),
      watch: unused("items.watch"),
      ...parts.items,
    },
    session: {
      signedIn: unused("session.signedIn"),
      login: unused("session.login"),
      logout: unused("session.logout"),
      ...parts.session,
    },
    capture: {
      linkState: unused("capture.linkState"),
      upload: unused("capture.upload"),
      ...parts.capture,
    },
  };
}

// Fixtures go through the contract's schemas, so a test cannot show a screen something
// the Worker would never send.
const blank = { title: null, description: null, photo: null, video: null, tags: ["雑貨"] };

function only<T>(items: ReadonlyArray<T>): T {
  const [item] = items;
  if (item === undefined) {
    throw new Error("unreachable: one item in, one item out");
  }
  return item;
}

export function catalogItem(
  fields: Partial<InferInput<typeof catalogPage>["items"][number]> & { id: string },
): CatalogItem {
  const page = { items: [{ ...blank, ...fields }], offset: 0, limit: 1, hasNext: false };
  return only(parse(catalogPage, page).items);
}

type OwnInput = InferInput<typeof inventory>["items"][number];

// A draft unless `status` says otherwise. Searched items need conditions, so they get
// one when the test does not care which.
export function ownItem(
  fields: { id: string; status?: OwnInput["status"]; criteria?: Array<Array<string>> } & Partial<
    Pick<OwnInput, "title" | "description" | "photo" | "video" | "preference" | "tags">
  >,
): OwnItem {
  const status = fields.status ?? "draft";
  const criteria = status === "draft" ? {} : { criteria: fields.criteria ?? [["雑貨"]] };
  const items = [{ ...blank, preference: null, ...fields, status, ...criteria }];
  return only(parse(inventory, { items }).items);
}

export const emptyCatalog = () =>
  Promise.resolve(ok({ items: [], offset: 0, limit: 12, hasNext: false }));

// Renders a feature at `path`. `location()` is the address the app would show.
export async function renderAt(path: string, api: Api, ui: ReactNode) {
  const memory = memoryLocation({ path, record: true });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const screen = await render(
    <QueryClientProvider client={client}>
      <ApiProvider api={api}>
        <Router hook={memory.hook} searchHook={memory.searchHook}>
          {ui}
        </Router>
      </ApiProvider>
    </QueryClientProvider>,
  );
  return { screen, location: () => memory.history.at(-1) ?? path };
}
