import "./match.css";
import { createSlide, partsOf } from "./slide.ts";

const selector = "[data-match]";
const page = document.querySelector<HTMLElement>(selector);
const here = location.pathname + location.search;

function swap(storage: () => Storage, key: string, value: string | null) {
  try {
    const store = storage();
    const before = store.getItem(key);
    if (value === null) {
      store.removeItem(key);
    } else {
      store.setItem(key, value);
    }
    return before;
  } catch {
    return value;
  }
}

const replyTimeoutMs = 4000;
async function stateIn(request: Promise<Response>) {
  const response = await request.catch(() => null);
  const text = response?.ok ? await response.text().catch(() => "") : "";
  const next = new DOMParser().parseFromString(text, "text/html");
  const { state, version } = next.querySelector<HTMLElement>(selector)?.dataset ?? {};
  return state && version ? { state, version } : null;
}
const stateNow = () => stateIn(fetch(here, { signal: AbortSignal.timeout(replyTimeoutMs) }));

const askEveryMs = 15_000;
function watch(version: string, busy: () => boolean) {
  const ask = async () => {
    if (document.visibilityState !== "visible" || busy()) {
      return;
    }
    const now = await stateNow();
    if (now && now.version !== version && !busy()) {
      location.replace(here);
    }
  };
  setInterval(() => void ask(), askEveryMs);
  document.addEventListener("visibilitychange", () => void ask());
}

function cover(media: Element) {
  const letter = document.createElement("span");
  letter.className = "letter";
  letter.ariaHidden = "true";
  letter.textContent = media.getAttribute("data-letter");
  media.replaceWith(letter);
}
function showStill(video: HTMLVideoElement) {
  if (!video.poster) {
    cover(video);
    return;
  }
  const still = new Image();
  still.alt = video.ariaLabel ?? "";
  still.dataset.letter = video.dataset.letter;
  still.addEventListener("error", () => cover(still));
  still.src = video.poster;
  video.replaceWith(still);
}
function coverBroken() {
  for (const image of document.querySelectorAll<HTMLImageElement>("img[data-letter]")) {
    if (image.complete && !image.naturalWidth) {
      cover(image);
    } else {
      image.addEventListener("error", () => cover(image));
    }
  }
  for (const video of document.querySelectorAll<HTMLVideoElement>("video[data-letter]")) {
    if (video.error) {
      showStill(video);
    } else {
      video.addEventListener("error", () => showStill(video));
    }
  }
}

function keepFocus(popover: HTMLElement) {
  popover.ariaModal = "true";
  popover.addEventListener("keydown", (event) => {
    if (event.key !== "Tab") {
      return;
    }
    event.preventDefault();
    const buttons: Array<Element | null> = [...popover.querySelectorAll("button")];
    const at = buttons.indexOf(document.activeElement);
    const next = event.shiftKey ? Math.max(at, 0) - 1 : at + 1;
    popover
      .querySelectorAll("button")
      .item((next + buttons.length) % buttons.length)
      .focus();
  });
}

const doubleTapMs = 500;

function bindAnswers(match: HTMLElement, id: string, version: string, fresh: boolean) {
  const button = match.querySelector<HTMLElement>(".slide");
  const parts = button && partsOf(button);
  if (!parts) {
    return () => false;
  }
  const forms = [...match.querySelectorAll<HTMLFormElement>(".confirm form")];
  const problems = match.querySelectorAll<HTMLElement>("[data-problem]");
  const controls = match.querySelectorAll<HTMLButtonElement>(".skip, .confirm button");
  let opened = -Infinity;
  const name = parts.label.textContent ?? "";
  const rest = matchMedia("(pointer: coarse)").matches ? `スライドで${name}` : name;
  let sending = false;

  function say(text: string) {
    for (const problem of problems) {
      problem.textContent = text;
    }
  }
  function setSending(next: boolean) {
    sending = next;
    match.toggleAttribute("data-sending", next);
    match.ariaBusy = String(next);
    for (const control of controls) {
      control.ariaDisabled = String(next);
    }
  }

  async function answer(decision: string) {
    if (sending) {
      return false;
    }
    setSending(true);
    say("");
    const reply = await stateIn(
      fetch(`/items/proposals/${id}/answer`, {
        method: "POST",
        body: new URLSearchParams({ decision }),
        signal: AbortSignal.timeout(10_000),
      }),
    );
    const now = reply ?? (await stateNow());
    if (now && now.state !== "unanswered") {
      swap(() => sessionStorage, "answered", id);
      location.replace(here);
      return true;
    }
    if (now && now.version !== version) {
      swap(() => sessionStorage, "overtaken", id);
      location.replace(here);
      return true;
    }
    setSending(false);
    say("送れませんでした。通信を確かめて、もう一度お試しください。");
    return false;
  }

  parts.label.textContent = rest;
  const slide = createSlide(parts, { rest, armed: "離すと決まります" }, () => {
    parts.label.textContent = "送っています";
    const [give, receive] = [".give .picture", ".receive .view"].map((picture) =>
      match.querySelector<HTMLElement>(picture),
    );
    const goal = parts.slide.querySelector<HTMLElement>(".goal");
    const moves = [
      { from: give, to: parts.knob },
      { from: receive, to: goal },
    ];
    const restore = moves.map(({ from, to }) => {
      const travels = from?.style.viewTransitionName ?? "";
      from?.style.setProperty("view-transition-name", "none");
      to?.style.setProperty("view-transition-name", travels);
      to?.style.setProperty("view-transition-class", "item");
      return () => {
        from?.style.setProperty("view-transition-name", travels);
        to?.style.setProperty("view-transition-name", "none");
      };
    });
    void answer("approve").then((arrived) => {
      if (!arrived) {
        restore.forEach((undo) => undo());
        slide.reset();
      }
    });
  });

  for (const form of forms) {
    const popover = form.closest<HTMLElement>("[popover]");
    popover?.addEventListener("beforetoggle", ({ newState, timeStamp }) => {
      if (newState === "open") {
        opened = timeStamp;
      }
      say("");
    });
    if (popover) {
      keepFocus(popover);
    }
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const pressed = form.querySelector<HTMLButtonElement>("[name=decision]");
      if (!pressed) {
        return;
      }
      const words = pressed.textContent;
      const { value } = pressed;
      pressed.textContent = "送っています";
      void answer(value).then((arrived) => {
        if (!arrived) {
          pressed.textContent = words;
        }
      });
    });
  }
  match.addEventListener(
    "click",
    (event) => {
      if (sending || event.timeStamp - opened < doubleTapMs) {
        event.preventDefault();
        event.stopPropagation();
      }
    },
    { capture: true },
  );
  if (swap(() => sessionStorage, "overtaken", null) === id) {
    say("相手が先に「交換する」と決めました。あなたの返事はまだ届いていません。");
  } else if (fresh) {
    slide.hint();
  }
  return () => sending || slide.held() || match.querySelector(":popover-open") !== null;
}

coverBroken();
if (page) {
  const { match: id = "", state = "", version = "" } = page.dataset;
  const fresh = swap(() => localStorage, "match-" + id, state) !== state;
  page.toggleAttribute("data-fresh", fresh);
  const answered = swap(() => sessionStorage, "answered", null) === id;
  page.toggleAttribute("data-answered", answered);
  if (answered) {
    page.querySelector("h1")?.focus({ preventScroll: true });
  }
  if (state === "unanswered") {
    watch(version, bindAnswers(page, id, version, fresh));
  } else if (state === "waiting") {
    watch(version, () => false);
  }
  addEventListener("pageshow", ({ persisted }) => {
    if (persisted) {
      location.reload();
    }
  });
}
