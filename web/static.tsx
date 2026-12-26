import { renderToStaticMarkup } from "react-dom/server";
import { Header, Shortcuts } from "./ui/header.tsx";
import type { Section } from "./ui/header.tsx";
import { Problem } from "./ui/problem.tsx";
import { Tags } from "./ui/tags.tsx";

export type { Section };

export const staticHeader = (section: Section, viewer: { unanswered: number } | null) =>
  renderToStaticMarkup(
    <Header section={section} unanswered={viewer?.unanswered ?? 0} signedIn={viewer !== null}>
      <Shortcuts section={section} signedIn={viewer !== null} />
    </Header>,
  );

export const staticTags = (tags: ReadonlyArray<string>) =>
  renderToStaticMarkup(<Tags tags={tags} />);

export const staticProblem = (text: string) =>
  renderToStaticMarkup(<Problem text={text} className="my-16" />);
