import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState } from "react";
import { Redirect, Route, Router, Switch } from "wouter";
import type { BaseLocationHook, BaseSearchHook } from "wouter";
import { ApiProvider, createApi } from "@/data/api.tsx";
import type { Api } from "@/data/api.tsx";
import { CapturePage } from "@/features/capture/CapturePage.tsx";
import { CatalogPage } from "@/features/catalog/CatalogPage.tsx";
import { InventoryPage } from "@/features/inventory/InventoryPage.tsx";
import { useLogin, useLogout } from "@/features/session/action.ts";
import { LoginForm } from "@/features/session/LoginForm.tsx";
import { useSetSignedIn, useSignedIn } from "@/features/session/query.ts";
import { WatchPage } from "@/features/watch/WatchPage.tsx";
import { browserHttp, watchUnauthorized } from "@/shared/infrastructure/http.ts";
import type { Http } from "@/shared/infrastructure/http.ts";
import { EmptyState } from "@/shared/ui/EmptyState.tsx";
import { AppShell } from "./AppShell.tsx";
import { routes } from "./routes.ts";

// The pages behind the session. Features do not know about each other; this is where
// the login form takes the place of a page whose session is missing.
function MemberPages() {
  const signedIn = useSignedIn();
  const login = useLogin();
  const logout = useLogout();
  if (signedIn === undefined) {
    return <AppShell>{null}</AppShell>;
  }
  if (!signedIn) {
    return (
      <AppShell>
        <title>ログイン | swap-item</title>
        <LoginForm onLogin={login} />
      </AppShell>
    );
  }
  return (
    <AppShell onLogout={logout}>
      <Switch>
        <Route path={routes.catalog}>
          <CatalogPage path={routes.catalog} />
        </Route>
        <Route path={routes.inventory}>
          <InventoryPage />
        </Route>
        <Route path={routes.watch}>{({ id }) => <WatchPage id={id} />}</Route>
        <Route>
          <Redirect to={routes.catalog} replace />
        </Route>
      </Switch>
    </AppShell>
  );
}

function Pages() {
  return (
    <Switch>
      <Route path={routes.capture}>
        {({ token }) => (
          <AppShell bare>
            <CapturePage token={token} />
          </AppShell>
        )}
      </Route>
      <Route path="/items/*?">
        <MemberPages />
      </Route>
      <Route>
        <AppShell bare>
          <EmptyState icon="alert" title="ページが見つかりません">
            リンクを確認してください。
          </EmptyState>
        </AppShell>
      </Route>
    </Switch>
  );
}

// A 401 from any request means the session ended: show the login form right away.
function SessionWatch({ http, children }: { http: Http; children: (api: Api) => React.ReactNode }) {
  const setSignedIn = useSetSignedIn();
  const [api] = useState(() => createApi(watchUnauthorized(http, () => setSignedIn(false))));
  return children(api);
}

export function App({
  http = browserHttp,
  location,
}: {
  // Replaces the network. Tests pass a function that answers from memory.
  http?: Http;
  // Replaces the address bar. Tests pass an in-memory location.
  location?: { hook: BaseLocationHook; searchHook: BaseSearchHook };
}) {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: { queries: { staleTime: 30_000, retry: 1, refetchOnWindowFocus: true } },
      }),
  );
  return (
    <QueryClientProvider client={client}>
      <SessionWatch http={http}>
        {(api) => (
          <ApiProvider api={api}>
            <Router {...location}>
              <Pages />
            </Router>
          </ApiProvider>
        )}
      </SessionWatch>
    </QueryClientProvider>
  );
}
