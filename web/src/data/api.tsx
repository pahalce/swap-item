import { createContext, use } from "react";
import type { ReactNode } from "react";
import { captureApi, xhrSendClip } from "./capture.ts";
import type { CaptureApi, SendClip } from "./capture.ts";
import { itemsApi } from "./items.ts";
import type { ItemsApi } from "./items.ts";
import { sessionApi } from "./session.ts";
import type { SessionApi } from "./session.ts";
import type { Http } from "@/shared/infrastructure/http.ts";

// Everything the features ask the Worker for. A feature's shell reads it from context,
// so a test renders the feature with functions that answer from memory.
export type Api = { items: ItemsApi; session: SessionApi; capture: CaptureApi };

export function createApi(http: Http, send: SendClip = xhrSendClip): Api {
  return { items: itemsApi(http), session: sessionApi(http), capture: captureApi(http, send) };
}

const ApiContext = createContext<Api | null>(null);

export function ApiProvider({ api, children }: { api: Api; children: ReactNode }) {
  return <ApiContext value={api}>{children}</ApiContext>;
}

export function useApi() {
  const api = use(ApiContext);
  if (!api) {
    throw new Error("ApiProvider is missing");
  }
  return api;
}
