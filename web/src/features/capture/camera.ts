// The device camera, behind the smallest interface the page needs. CapturePage takes a
// `Camera` as a prop, so tests record from a canvas instead of a real device.
export type CameraSession = {
  // The live picture, for the preview.
  stream: MediaStream;
  // Starts recording. `onClip` receives the video once `stop` is called.
  // Returns false when this device cannot record after all.
  start(onClip: (clip: Blob) => void): boolean;
  stop(): void;
  // Turns the camera off. Safe to call more than once.
  close(): void;
};

export type Camera = {
  // null when the page cannot record: no permission, no camera, or no MediaRecorder.
  open(): Promise<CameraSession | null>;
};

const formats = ["video/mp4", "video/webm"];

export const browserCamera: Camera = {
  async open() {
    if (typeof MediaRecorder === "undefined" || !navigator.mediaDevices) {
      return null;
    }
    const mimeType = formats.find((type) => MediaRecorder.isTypeSupported(type));
    if (!mimeType) {
      return null;
    }
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" } },
        audio: true,
      });
    } catch {
      return null;
    }
    let recorder: MediaRecorder | null = null;
    return {
      stream,
      start(onClip) {
        try {
          const chunks: Array<Blob> = [];
          recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 5_000_000 });
          recorder.addEventListener("dataavailable", (event) => chunks.push(event.data));
          recorder.addEventListener("stop", () => onClip(new Blob(chunks, { type: mimeType })));
          recorder.start();
          return true;
        } catch {
          return false;
        }
      },
      stop() {
        if (recorder?.state === "recording") {
          recorder.stop();
        }
      },
      close() {
        for (const track of stream.getTracks()) {
          track.stop();
        }
      },
    };
  },
};

// Goes back to the chat the link was opened from: closes a tab the chat opened,
// otherwise steps back in history.
export function leavePage() {
  if (window.history.length === 1 || window.opener) {
    window.close();
  } else if (document.referrer) {
    window.history.back();
  }
}
