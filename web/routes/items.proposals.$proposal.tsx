import { createFileRoute } from "@tanstack/react-router";
import { is } from "valibot";
import { matchesData } from "../contract.ts";
import { titled } from "../document.ts";
import { titleOf } from "../screens/matches/words.ts";

export const Route = createFileRoute("/items/proposals/$proposal")({
  head: ({ match, matches, params: { proposal } }) => {
    const loaded = matches
      .map(({ loaderData }) => loaderData)
      .find((candidate) => is(matchesData, candidate));
    const data = match.context.screens.matches.latest() ?? loaded ?? null;
    return { meta: [{ title: titled(titleOf(proposal, data)) }] };
  },
});
