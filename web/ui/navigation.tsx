import { createContext, use } from "react";
import type { ComponentType, ReactNode } from "react";
import { LinkContext } from "./link.tsx";
import type { LinkProps } from "./link.tsx";

export { Link } from "./link.tsx";
export type { LinkProps } from "./link.tsx";

type Navigation = {
  go: (href: string) => void;
  restart: (href: string) => void;
  reload: () => void;
};

const NavigationContext = createContext<Navigation>({
  go: (href) => location.assign(href),
  restart: (href) => location.assign(href),
  reload: () => location.reload(),
});

export function NavigationProvider({
  value: { Link, ...navigation },
  children,
}: {
  value: Navigation & { Link: ComponentType<LinkProps> };
  children: ReactNode;
}) {
  return (
    <LinkContext value={Link}>
      <NavigationContext value={navigation}>{children}</NavigationContext>
    </LinkContext>
  );
}

export const useNavigation = () => use(NavigationContext);
