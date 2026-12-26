import { useState, useSyncExternalStore } from "react";
import type { ReactNode } from "react";
import type { MatchesData } from "../../contract.ts";
import { Page } from "../../ui/frame.tsx";
import { Toasts } from "../../ui/toast.tsx";
import { MatchDetail } from "./detail.tsx";
import { MatchList } from "./list.tsx";
import { countUnanswered } from "./model.ts";
import type { MatchesStore } from "./store.ts";

export function MatchesScreen({
  loaded,
  store,
  opened,
  waitingForNew = false,
  onAnswered,
}: {
  loaded: MatchesData;
  store: MatchesStore;
  opened: string | null;
  waitingForNew?: boolean;
  onAnswered: () => void;
}) {
  const data = useSyncExternalStore(
    (changed) => store.subscribe(changed),
    () => store.latest() ?? loaded,
    () => loaded,
  );
  const [lastOpened, setLastOpened] = useState(opened);
  if (opened && opened !== lastOpened) {
    setLastOpened(opened);
  }
  let body: ReactNode = <MatchList data={data} lastOpened={lastOpened} onOpen={setLastOpened} />;
  if (opened) {
    const notYetHere = waitingForNew && !data.offers.some(({ id }) => id === opened);
    body = notYetHere ? null : (
      <MatchDetail key={opened} id={opened} data={data} store={store} onAnswered={onAnswered} />
    );
  }
  return (
    <Page section="matches" unanswered={countUnanswered(data.offers)}>
      {body}
      <Toasts />
    </Page>
  );
}
