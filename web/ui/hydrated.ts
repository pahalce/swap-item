import { useSyncExternalStore } from "react";

const nothingToWatch = () => () => undefined;

export const useHydrated = () =>
  useSyncExternalStore(
    nothingToWatch,
    () => true,
    () => false,
  );
