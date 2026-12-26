import { createContext, createElement, use } from "react";
import type { ComponentPropsWithRef, ComponentType } from "react";

export type LinkProps = Omit<ComponentPropsWithRef<"a">, "href"> & {
  href: string;
  ready?: boolean;
};

const PlainLink = ({ ready: _, children, ...props }: LinkProps) => <a {...props}>{children}</a>;

export const LinkContext = createContext<ComponentType<LinkProps>>(PlainLink);

export function Link(props: LinkProps) {
  return createElement(use(LinkContext), props);
}
