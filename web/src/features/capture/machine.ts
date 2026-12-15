import { videoLimitBytes } from "../../../../src/adapters/inbound/web.ts";

export const maxSeconds = 30;

// Why a clip cannot be sent as it is, or why sending it did not work.
// `rejected` is the Worker turning the clip down, with its explanation when it gave one.
export type Problem =
  | { kind: "empty" | "too_large" | "offline" }
  | { kind: "rejected"; message: string | null };

// Every screen of the capture page. The camera and the network live outside:
// they report what happened as events, and `reduce` decides what is shown next.
export type CaptureStep =
  // Asking the device for its camera and microphone.
  | { step: "opening" }
  // The live picture is showing and recording can start.
  | { step: "ready" }
  | { step: "recording"; seconds: number }
  // This browser cannot record in the page: hand over to the device's camera app.
  | { step: "fallback" }
  | { step: "review"; clip: Blob; problem: Problem | null }
  // `sent` is the share of the clip that has left the device, 0 to 1.
  | { step: "sending"; clip: Blob; sent: number }
  | { step: "done" }
  // The link stopped accepting a video while the page was open.
  | { step: "gone"; reason: "uploaded" | "unavailable" };

export type CaptureEvent =
  | { type: "camera_opened" }
  | { type: "camera_failed" }
  | { type: "recording_started" }
  | { type: "second_passed" }
  | { type: "clip_ready"; clip: Blob }
  | { type: "retake" }
  | { type: "send_started" }
  | { type: "progress"; sent: number }
  | { type: "sent" }
  | { type: "send_failed"; problem: Problem }
  | { type: "link_gone"; reason: "uploaded" | "unavailable" };

export const initialStep: CaptureStep = { step: "opening" };

function inspect(clip: Blob): Problem | null {
  if (clip.size === 0) {
    return { kind: "empty" };
  }
  return clip.size > videoLimitBytes ? { kind: "too_large" } : null;
}

// A clip that is empty or over the limit can only be retaken.
export function canSend(state: CaptureStep) {
  return (
    state.step === "review" &&
    state.problem?.kind !== "empty" &&
    state.problem?.kind !== "too_large"
  );
}

// True once the recording has run for as long as it is allowed to.
export function reachedLimit(state: CaptureStep) {
  return state.step === "recording" && state.seconds >= maxSeconds;
}

// An event that does not belong to the current step is ignored, so a late callback
// from the camera or the network cannot move the page backwards.
export function reduce(state: CaptureStep, event: CaptureEvent): CaptureStep {
  switch (event.type) {
    case "camera_opened":
      return state.step === "opening" ? { step: "ready" } : state;
    case "camera_failed":
      return state.step === "opening" || state.step === "ready" ? { step: "fallback" } : state;
    case "recording_started":
      return state.step === "ready" ? { step: "recording", seconds: 0 } : state;
    case "second_passed":
      return state.step === "recording" && state.seconds < maxSeconds
        ? { step: "recording", seconds: state.seconds + 1 }
        : state;
    case "clip_ready":
      return state.step === "recording" || state.step === "fallback"
        ? { step: "review", clip: event.clip, problem: inspect(event.clip) }
        : state;
    case "retake":
      return state.step === "review" ? { step: "opening" } : state;
    case "send_started":
      return canSend(state) && state.step === "review"
        ? { step: "sending", clip: state.clip, sent: 0 }
        : state;
    case "progress":
      return state.step === "sending"
        ? { ...state, sent: Math.max(state.sent, Math.min(1, event.sent)) }
        : state;
    case "sent":
      return state.step === "sending" ? { step: "done" } : state;
    case "send_failed":
      return state.step === "sending"
        ? { step: "review", clip: state.clip, problem: event.problem }
        : state;
    case "link_gone":
      return state.step === "done" ? state : { step: "gone", reason: event.reason };
  }
}
