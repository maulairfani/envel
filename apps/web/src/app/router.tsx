import {
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  redirect,
} from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import type { TransactionListDto, WorkspaceSnapshotDto } from "@envel/contracts";
import { authClient } from "../lib/auth";
import { apiFetch } from "../lib/api";
import { currentMonthPeriod } from "../lib/format";
import { queryKeys } from "../lib/query-keys";
import { AppShell } from "../components/layout/AppShell";
import { AuthPage } from "../features/auth/AuthPage";
import { BudgetView, SettingsView, TransactionsView } from "./views";

const rootRoute = createRootRoute({
  component: () => <Outlet />,
});

const loginRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/login",
  component: () => <AuthPage mode="login" />,
});

const registerRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/register",
  component: () => <AuthPage mode="register" />,
});

const authLayoutRoute = createRoute({
  getParentRoute: () => rootRoute,
  id: "_auth",
  beforeLoad: async ({ location }) => {
    const session = await authClient.getSession();
    if (!session.data?.user) {
      throw redirect({
        to: "/login",
        search: {
          redirect: location.href,
        },
      });
    }
    return {
      user: session.data.user,
    };
  },
  component: AuthLayoutComponent,
});

function AuthLayoutComponent() {
  const { user } = authLayoutRoute.useRouteContext();
  const period = currentMonthPeriod();

  const workspaceQuery = useQuery({
    queryKey: queryKeys.workspace(period),
    queryFn: () =>
      apiFetch<WorkspaceSnapshotDto>(`/workspace?period=${period}`),
  });

  const txCountQuery = useQuery({
    queryKey: queryKeys.transactions({ limit: 1, offset: 0 }),
    queryFn: () =>
      apiFetch<TransactionListDto>("/transactions?limit=1&offset=0"),
  });

  return (
    <AppShell
      user={user}
      accounts={workspaceQuery.data?.accounts}
      accountsLoading={workspaceQuery.isLoading}
      transactionCount={txCountQuery.data?.total}
    >
      <Outlet />
    </AppShell>
  );
}

const budgetRoute = createRoute({
  getParentRoute: () => authLayoutRoute,
  path: "/",
  component: BudgetView,
});

const transactionsRoute = createRoute({
  getParentRoute: () => authLayoutRoute,
  path: "/transactions",
  component: TransactionsView,
});

const settingsRoute = createRoute({
  getParentRoute: () => authLayoutRoute,
  path: "/settings",
  component: SettingsView,
});

const routeTree = rootRoute.addChildren([
  loginRoute,
  registerRoute,
  authLayoutRoute.addChildren([budgetRoute, transactionsRoute, settingsRoute]),
]);

export const router = createRouter({
  routeTree,
  defaultPreload: "intent",
});

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}
