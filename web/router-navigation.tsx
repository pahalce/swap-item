import { Link as RouterLink, useRouter } from "@tanstack/react-router";
import { useEffect, useMemo } from "react";
import type { ReactNode } from "react";
import { NavigationProvider } from "./ui/navigation.tsx";
import type { LinkProps } from "./ui/navigation.tsx";

const reactScreens = /^\/items\/(?:swipe|proposals)(?:\/|$)/u;

function Link({ href, ready = false, children, ...props }: LinkProps) {
  if (!reactScreens.test(href)) {
    return (
      <a {...props} href={href}>
        {children}
      </a>
    );
  }
  return (
    <RouterLink
      {...props}
      to={href}
      preload={ready ? "viewport" : "intent"}
      activeOptions={{ exact: true }}
    >
      {children}
    </RouterLink>
  );
}

export function RouterNavigation({ children }: { children: ReactNode }) {
  const router = useRouter();
  const navigation = useMemo(
    () => ({
      Link,
      go: (href: string) => {
        if (reactScreens.test(href)) {
          void router.navigate({ to: href });
        } else {
          location.assign(href);
        }
      },
      restart: (href: string) => location.assign(href),
      reload: () => location.reload(),
    }),
    [router],
  );
  useEffect(
    () =>
      router.subscribe("onRendered", ({ fromLocation, pathChanged }) => {
        if (fromLocation && pathChanged) {
          document.querySelector<HTMLElement>("main h1")?.focus({ preventScroll: true });
        }
      }),
    [router],
  );
  return <NavigationProvider value={navigation}>{children}</NavigationProvider>;
}
