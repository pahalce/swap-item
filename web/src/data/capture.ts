import { parse, safeParse, object, string } from "valibot";
import { captureState, webPaths } from "../../../src/adapters/inbound/web.ts";
import type { CaptureState } from "../../../src/adapters/inbound/web.ts";
import type { Http } from "@/shared/infrastructure/http.ts";
import { err, ok } from "@/shared/lib/result.ts";
import type { Result } from "@/shared/lib/result.ts";

export type LinkState = CaptureState["state"];
// Why the Worker did not keep the video. `rejected` carries its explanation, such as
// an unsupported format; the link stays usable, so the person can try again.
export type UploadFailure =
  | { reason: "uploaded" | "unavailable" }
  | { reason: "rejected"; message: string | null };

// Sends the clip and reports how much of it has left the device (0 to 1).
export type SendClip = (
  path: string,
  clip: Blob,
  onProgress: (sent: number) => void,
) => Promise<{ status: number; body: unknown }>;

export type CaptureApi = ReturnType<typeof captureApi>;

export function captureApi(http: Http, send: SendClip) {
  return {
    async linkState(token: string): Promise<LinkState> {
      const path = webPaths.captureState(token);
      const response = await http(path, { headers: { accept: "application/json" } });
      if (!response.ok) {
        throw new Error(`GET ${path} responded ${response.status}`);
      }
      return parse(captureState, await response.json()).state;
    },
    async upload(
      token: string,
      clip: Blob,
      onProgress: (sent: number) => void,
    ): Promise<Result<null, UploadFailure>> {
      const { status, body } = await send(webPaths.capture(token), clip, onProgress);
      if (status >= 200 && status < 300) {
        return ok(null);
      }
      const gone = safeParse(captureState, body);
      if (gone.success && gone.output.state !== "ready") {
        return err({ reason: gone.output.state });
      }
      const explained = safeParse(object({ error: string() }), body);
      return err({
        reason: "rejected",
        message: explained.success ? explained.output.error : null,
      });
    },
  };
}

// `fetch` cannot report upload progress, and a video takes long enough on a phone
// connection that people need to see it move.
export const xhrSendClip: SendClip = (path, clip, onProgress) =>
  new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open("POST", path);
    request.responseType = "text";
    request.upload.addEventListener("progress", (event) => {
      if (event.lengthComputable && event.total > 0) {
        onProgress(event.loaded / event.total);
      }
    });
    request.addEventListener("load", () => {
      let body: unknown = null;
      try {
        body = JSON.parse(request.responseText);
      } catch {
        // Not every failure has a JSON body.
      }
      resolve({ status: request.status, body });
    });
    request.addEventListener("error", () => reject(new Error(`POST ${path} failed`)));
    request.addEventListener("abort", () => reject(new Error(`POST ${path} was aborted`)));
    request.send(clip);
  });
