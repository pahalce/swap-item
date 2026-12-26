import { StartClient } from "@tanstack/react-start/client";
import { startTransition } from "react";
import { hydrateRoot } from "react-dom/client";
import { pressThroughTransition } from "./press-through-transition.ts";

pressThroughTransition();
startTransition(() => {
  hydrateRoot(document, <StartClient />);
});
