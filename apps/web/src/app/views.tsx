import { useQuery } from "@tanstack/react-query";
import type { TransactionListDto, WorkspaceSnapshotDto } from "@envel/contracts";
import { apiFetch } from "../lib/api";
import { currentMonthPeriod, formatIDR, formatMonthLabel } from "../lib/format";
import { queryKeys } from "../lib/query-keys";
import { Badge } from "../components/ui/Badge";
import { EmptyState } from "../components/ui/EmptyState";
import { Skeleton } from "../components/ui/Skeleton";

export function BudgetView() {
  const period = currentMonthPeriod();
  const workspaceQuery = useQuery({
    queryKey: queryKeys.workspace(period),
    queryFn: () =>
      apiFetch<WorkspaceSnapshotDto>(`/workspace?period=${period}`),
  });

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-[20px] font-semibold tracking-[-0.02em]">
            Budget
          </h1>
          <p className="text-[13px] text-[var(--text-muted)]">
            {formatMonthLabel(period)}
          </p>
        </div>
        {workspaceQuery.data && (
          <Badge
            variant={
              workspaceQuery.data.readyToAssign >= 0 ? "positive" : "negative"
            }
          >
            Ready to Assign:{" "}
            <span className="amount mono">
              {formatIDR(workspaceQuery.data.readyToAssign)}
            </span>
          </Badge>
        )}
      </div>

      {workspaceQuery.isLoading ? (
        <div className="space-y-3">
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-40 w-full" />
        </div>
      ) : workspaceQuery.isError ? (
        <EmptyState
          title="Unable to load workspace"
          description={
            workspaceQuery.error instanceof Error
              ? workspaceQuery.error.message
              : "Please check your connection and try again."
          }
        />
      ) : (
        <EmptyState
          title="Envelope budget workspace ready"
          description={`${workspaceQuery.data?.envelopes.length ?? 0} envelopes loaded for ${formatMonthLabel(period)}. Milestone 2 will render the full allocation table here.`}
        />
      )}
    </div>
  );
}

export function TransactionsView() {
  const txQuery = useQuery({
    queryKey: queryKeys.transactions({ limit: 50, offset: 0 }),
    queryFn: () =>
      apiFetch<TransactionListDto>("/transactions?limit=50&offset=0"),
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-[20px] font-semibold tracking-[-0.02em]">
          Transactions
        </h1>
        <p className="text-[13px] text-[var(--text-muted)]">
          Ledger entries across all accounts
        </p>
      </div>

      {txQuery.isLoading ? (
        <div className="space-y-2">
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
        </div>
      ) : txQuery.isError ? (
        <EmptyState
          title="Unable to load transactions"
          description={
            txQuery.error instanceof Error
              ? txQuery.error.message
              : "Please check your connection and try again."
          }
        />
      ) : (
        <EmptyState
          title="Transactions ledger ready"
          description={`${txQuery.data?.total ?? 0} total transactions found. Milestone 3 will render the full ledger table and filters here.`}
        />
      )}
    </div>
  );
}

export function SettingsView() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-[20px] font-semibold tracking-[-0.02em]">
          Settings
        </h1>
        <p className="text-[13px] text-[var(--text-muted)]">
          Accounts, categories, and preferences
        </p>
      </div>

      <EmptyState
        title="Settings workspace ready"
        description="Account management, categories, and preferences will be wired here in Milestone 4."
      />
    </div>
  );
}
