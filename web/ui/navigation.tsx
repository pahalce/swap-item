import { createContext, use } from "react";
import type { ComponentPropsWithRef, ComponentType, ReactNode } from "react";

export type LinkProps = Omit<ComponentPropsWithRef<"a">, "href"> & {
  href: string;
  ready?: boolean;
};

type Navigation = {
  Link: ComponentType<LinkProps>;
  go: (href: string) => void;
  restart: (href: string) => void;
  reload: () => void;
};

const plainNavigation: Navigation = {
  Link: ({ ready: _, children, ...props }) => <a {...props}>{children}</a>,
  go: (href) => location.assign(href),
  restart: (href) => location.assign(href),
  reload: () => location.reload(),
};

const NavigationContext = createContext(plainNavigation);

export function NavigationProvider({
  value,
  children,
}: {
  value: Navigation;
  children: ReactNode;
}) {
  return <NavigationContext value={value}>{children}</NavigationContext>;
}

export const useNavigation = () => use(NavigationContext);

export function Link(props: LinkProps) {
  const { Link: Actual } = useNavigation();
  return <Actual {...props} />;
}
