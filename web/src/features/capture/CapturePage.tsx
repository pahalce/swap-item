import { useEffect, useReducer, useRef, useState } from "react";
import { useApi } from "@/data/api.tsx";
import { browserCamera, leavePage } from "./camera.ts";
import type { Camera, CameraSession } from "./camera.ts";
import { CaptureView } from "./CaptureView.tsx";
import type { CaptureScreen } from "./CaptureView.tsx";
import { initialStep, reachedLimit, reduce } from "./machine.ts";
import { useLinkState } from "./query.ts";

// The shell of the capture page. It owns everything that touches the outside (the
// camera, the clock, the upload) and reports each outcome to `reduce` as an event.
export function CapturePage({
  token,
  camera = browserCamera,
  leave = leavePage,
}: {
  token: string;
  camera?: Camera;
  leave?: () => void;
}) {
  const { capture } = useApi();
  const link = useLinkState(token);
  const [state, dispatch] = useReducer(reduce, initialStep);
  const session = useRef<CameraSession | null>(null);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const usable = link.data === "ready";

  function closeCamera() {
    session.current?.close();
    session.current = null;
    setStream(null);
  }

  // Turn the camera on whenever the page is waiting for it, and off when it is not needed.
  useEffect(() => {
    if (!usable || state.step !== "opening") {
      return;
    }
    let cancelled = false;
    void camera.open().then((opened) => {
      if (cancelled) {
        opened?.close();
        return;
      }
      session.current = opened;
      setStream(opened?.stream ?? null);
      dispatch({ type: opened ? "camera_opened" : "camera_failed" });
    });
    return () => {
      cancelled = true;
    };
  }, [usable, state.step, camera]);

  useEffect(() => () => session.current?.close(), []);
  useEffect(() => {
    window.addEventListener("pagehide", closeCamera);
    return () => window.removeEventListener("pagehide", closeCamera);
  }, []);

  // The clock while recording, and the stop at the time limit.
  useEffect(() => {
    if (state.step !== "recording") {
      return;
    }
    const timer = setInterval(() => dispatch({ type: "second_passed" }), 1000);
    return () => clearInterval(timer);
  }, [state.step]);
  const overtime = reachedLimit(state);
  useEffect(() => {
    if (overtime) {
      session.current?.stop();
    }
  }, [overtime]);

  // The clip under review, as a URL the player can read. Made when a clip arrives and
  // released when it is retaken; a clip that was sent goes away with the page.
  const [clipUrl, setClipUrl] = useState<string | null>(null);
  function review(clip: Blob) {
    setClipUrl(URL.createObjectURL(clip));
    dispatch({ type: "clip_ready", clip });
  }
  function retake() {
    if (clipUrl) {
      URL.revokeObjectURL(clipUrl);
    }
    setClipUrl(null);
    dispatch({ type: "retake" });
  }

  // Once the video is in, go back to the chat without making the person find the way.
  const done = state.step === "done";
  useEffect(() => {
    if (!done) {
      return;
    }
    const timer = setTimeout(leave, 1800);
    return () => clearTimeout(timer);
  }, [done, leave]);

  function record() {
    const started = session.current?.start((recorded) => {
      closeCamera();
      review(recorded);
    });
    if (started) {
      dispatch({ type: "recording_started" });
    } else {
      closeCamera();
      dispatch({ type: "camera_failed" });
    }
  }

  async function send() {
    if (state.step !== "review") {
      return;
    }
    dispatch({ type: "send_started" });
    try {
      const result = await capture.upload(token, state.clip, (sent) =>
        dispatch({ type: "progress", sent }),
      );
      if (result.ok) {
        dispatch({ type: "sent" });
      } else if (result.error.reason === "rejected") {
        dispatch({
          type: "send_failed",
          problem: { kind: "rejected", message: result.error.message },
        });
      } else {
        dispatch({ type: "link_gone", reason: result.error.reason });
      }
    } catch {
      dispatch({ type: "send_failed", problem: { kind: "offline" } });
    }
  }

  let screen: CaptureScreen = state;
  if (link.isPending) {
    screen = { step: "checking" };
  } else if (link.isError) {
    screen = { step: "check_failed" };
  } else if (link.data !== "ready" && state.step !== "done") {
    screen = { step: "gone", reason: link.data };
  }

  return (
    <>
      <title>商品の撮影 | swap-item</title>
      <CaptureView
        screen={screen}
        stream={stream}
        clipUrl={clipUrl}
        actions={{
          onRecord: record,
          onStop: () => session.current?.stop(),
          onFile: review,
          onRetake: retake,
          onSend: () => void send(),
          onLeave: leave,
          onRecheck: () => void link.refetch(),
        }}
      />
    </>
  );
}
