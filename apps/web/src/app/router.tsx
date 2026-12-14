import * as React from "react";
import {
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  redirect,
  useNavigate,
  useRouterState,
} from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import type {
  AccountBalanceDto,
  TransactionListDto,
  TransactionType,
  UserSettingsDto,
  WorkspaceSnapshotDto,
} from "@envel/contracts";
import { AppShell } from "../components/layout/AppShell";
import { AccountModal } from "../features/accounts";
import { AuthPage } from "../features/auth/AuthPage";
import { ConsentPage } from "../features/auth/ConsentPage";
import { BudgetPage } from "../features/budget";
import { SettingsPage, type SettingsTab } from "../features/settings";
import {
  TransactionModal,
  TransactionsPage,
  type TransactionFilters,
} from "../features/transactions";
import { apiFetch } from "../lib/api";
import { authClient } from "../lib/auth";
import { currentMonthPeriod, normalizeMonthKey } from "../lib/format";
import { queryKeys } from "../lib/query-keys";

const VALID_TX_TYPES = new Set<TransactionType>([
  "expense",
  "income",
  "transfer",
  "adjustment",
]);
const VALID_SETTINGS_TABS = new Set<SettingsTab>([
  "general",
  "account",
  "mcp",
  "categories",
  "archive",
]);

function parseOptionalString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim().length > 0
    ? value.trim()
    : undefined;
}

function parseOptionalNumber(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isFinite(value) && value >= 0) {
    return value;
  }
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    if (Number.isFinite(parsed) && parsed >= 0) {
      return parsed;
    }
  }
  return undefined;
}

function parseBudgetPeriod(value: unknown): string | undefined {
  if (typeof value !== "string" || !value.trim()) return undefined;
  try {
    return normalizeMonthKey(value);
  } catch {
    return undefined;
  }
}

function useMonthStartDay(): number {
  const { data } = useQuery({
    queryKey: queryKeys.settings,
    queryFn: () => apiFetch<UserSettingsDto>("/settings"),
  });
  return data?.monthStartDay ?? 1;
}

const rootRoute = createRootRoute({
  component: () => <Outlet />,
});

const loginRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/login",
  validateSearch: (search: Record<string, unknown>): { redirect?: string } => {
    const redirectTarget = parseOptionalString(search.redirect);
    return redirectTarget ? { redirect: redirectTarget } : {};
  },
  component: () => <AuthPage mode="login" />,
});

const registerRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/register",
  validateSearch: (search: Record<string, unknown>): { redirect?: string } => {
    const redirectTarget = parseOptionalString(search.redirect);
    return redirectTarget ? { redirect: redirectTarget } : {};
  },
  component: () => <AuthPage mode="register" />,
});

const consentRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/consent",
  component: () => <ConsentPage />,
});

interface GlobalModalContextValue {
  openNewTransaction: (defaultAccountId?: string) => void;
}

const GlobalModalContext = React.createContext<GlobalModalContextValue | null>(
  null,
);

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
  const navigate = useNavigate();
  const routerSearch = useRouterState({
    select: (s) => s.location.search as Record<string, unknown>,
  });
  const monthStartDay = useMonthStartDay();
  const activePeriod =
    parseBudgetPeriod(routerSearch?.period) ??
    currentMonthPeriod(new Date(), monthStartDay);

  const [txModalOpen, setTxModalOpen] = React.useState(false);
  const [txDefaultAccountId, setTxDefaultAccountId] = React.useState<
    string | undefined
  >(undefined);

  const [accountModalOpen, setAccountModalOpen] = React.useState(false);
  const [editingAccount, setEditingAccount] =
    React.useState<AccountBalanceDto | null>(null);

  const workspaceQuery = useQuery({
    queryKey: queryKeys.workspace(activePeriod),
    queryFn: () =>
      apiFetch<WorkspaceSnapshotDto>(`/workspace?period=${activePeriod}`),
  });

  const txCountQuery = useQuery({
    queryKey: queryKeys.transactions({ limit: 1, offset: 0 }),
    queryFn: () =>
      apiFetch<TransactionListDto>("/transactions?limit=1&offset=0"),
  });

  const openNewTransaction = React.useCallback((defaultAccountId?: string) => {
    setTxDefaultAccountId(defaultAccountId);
    setTxModalOpen(true);
  }, []);

  const globalContextValue = React.useMemo<GlobalModalContextValue>(
    () => ({ openNewTransaction }),
    [openNewTransaction],
  );

  return (
    <GlobalModalContext.Provider value={globalContextValue}>
      <AppShell
        user={user}
        accounts={workspaceQuery.data?.accounts}
        accountsLoading={workspaceQuery.isLoading}
        transactionCount={txCountQuery.data?.total}
        onNewTransaction={() => openNewTransaction()}
        onNewAccount={() => {
          setEditingAccount(null);
          setAccountModalOpen(true);
        }}
        onEditAccount={(account) => {
          setEditingAccount(account);
          setAccountModalOpen(true);
        }}
        onSelectAccount={(account) => {
          void navigate({
            to: "/transactions",
            search: {
              accountId: account.id,
              limit: 50,
              offset: 0,
            },
          });
        }}
      >
        <Outlet />
      </AppShell>

      <TransactionModal
        open={txModalOpen}
        onOpenChange={setTxModalOpen}
        defaultAccountId={txDefaultAccountId}
      />

      <AccountModal
        open={accountModalOpen}
        onOpenChange={setAccountModalOpen}
        account={editingAccount}
        period={activePeriod}
      />
    </GlobalModalContext.Provider>
  );
}

const budgetRoute = createRoute({
  getParentRoute: () => authLayoutRoute,
  path: "/",
  validateSearch: (search: Record<string, unknown>): { period?: string } => {
    const period = parseBudgetPeriod(search.period);
    return period ? { period } : {};
  },
  component: BudgetRouteComponent,
});

function BudgetRouteComponent() {
  const search = budgetRoute.useSearch();
  const navigate = useNavigate({ from: budgetRoute.fullPath });
  const monthStartDay = useMonthStartDay();
  const period = search.period ?? currentMonthPeriod(new Date(), monthStartDay);

  return (
    <BudgetPage
      period={period}
      onPeriodChange={(nextPeriod) => {
        void navigate({
          search: { period: nextPeriod },
        });
      }}
    />
  );
}

const transactionsRoute = createRoute({
  getParentRoute: () => authLayoutRoute,
  path: "/transactions",
  validateSearch: (search: Record<string, unknown>): TransactionFilters => {
    const rawType = parseOptionalString(search.type);
    const type =
      rawType && VALID_TX_TYPES.has(rawType as TransactionType)
        ? (rawType as TransactionType)
        : undefined;

    return {
      search: parseOptionalString(search.search),
      type,
      accountId: parseOptionalString(search.accountId),
      categoryId: parseOptionalString(search.categoryId),
      envelopeId: parseOptionalString(search.envelopeId),
      fromDate: parseOptionalString(search.fromDate),
      toDate: parseOptionalString(search.toDate),
      limit: parseOptionalNumber(search.limit),
      offset: parseOptionalNumber(search.offset),
    };
  },
  component: TransactionsRouteComponent,
});

function TransactionsRouteComponent() {
  const filters = transactionsRoute.useSearch();
  const navigate = useNavigate({ from: transactionsRoute.fullPath });
  const globalModals = React.useContext(GlobalModalContext);

  return (
    <TransactionsPage
      filters={filters}
      onFiltersChange={(nextFilters) => {
        void navigate({
          search: {
            search: parseOptionalString(nextFilters.search),
            type: nextFilters.type,
            accountId: parseOptionalString(nextFilters.accountId),
            categoryId: parseOptionalString(nextFilters.categoryId),
            envelopeId: parseOptionalString(nextFilters.envelopeId),
            fromDate: parseOptionalString(nextFilters.fromDate),
            toDate: parseOptionalString(nextFilters.toDate),
            limit: nextFilters.limit,
            offset: nextFilters.offset,
          },
        });
      }}
      onOpenNewTransaction={() =>
        globalModals?.openNewTransaction(filters.accountId)
      }
    />
  );
}

const settingsRoute = createRoute({
  getParentRoute: () => authLayoutRoute,
  path: "/settings",
  validateSearch: (search: Record<string, unknown>): { tab?: SettingsTab } => {
    const rawTab = parseOptionalString(search.tab);
    const tab =
      rawTab && VALID_SETTINGS_TABS.has(rawTab as SettingsTab)
        ? (rawTab as SettingsTab)
        : undefined;
    return tab ? { tab } : {};
  },
  component: SettingsRouteComponent,
});

function SettingsRouteComponent() {
  const { user } = authLayoutRoute.useRouteContext();
  const search = settingsRoute.useSearch();
  const navigate = useNavigate({ from: settingsRoute.fullPath });

  return (
    <SettingsPage
      user={user}
      activeTab={search.tab ?? "general"}
      onTabChange={(nextTab) => {
        void navigate({
          search: { tab: nextTab },
        });
      }}
    />
  );
}

const routeTree = rootRoute.addChildren([
  loginRoute,
  registerRoute,
  consentRoute,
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
