import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import type {
  AccountDto,
  CategoryDto,
  EnvelopeDto,
  TransactionDto,
  TransactionListDto,
} from "@envel/contracts";
import { Button } from "../../components/ui/Button";
import { Skeleton } from "../../components/ui/Skeleton";
import { apiFetch } from "../../lib/api";
import { queryKeys } from "../../lib/query-keys";
import { FilterBar } from "./FilterBar";
import { LedgerTable } from "./LedgerTable";
import { TransactionModal } from "./TransactionModal";
import {
  buildTransactionsQueryString,
  type TransactionFilters,
} from "./helpers";

export interface TransactionsPageProps {
  filters?: TransactionFilters;
  onFiltersChange?: (next: TransactionFilters) => void;
  onOpenNewTransaction?: () => void;
}

const DEFAULT_LIMIT = 50;

export function TransactionsPage({
  filters: controlledFilters,
  onFiltersChange,
  onOpenNewTransaction,
}: TransactionsPageProps) {
  const [internalFilters, setInternalFilters] =
    React.useState<TransactionFilters>({
      limit: DEFAULT_LIMIT,
      offset: 0,
    });

  const filters = controlledFilters ?? internalFilters;
  const setFilters = React.useCallback(
    (next: TransactionFilters) => {
      if (onFiltersChange) {
        onFiltersChange(next);
      } else {
        setInternalFilters(next);
      }
    },
    [onFiltersChange],
  );

  const [modalOpen, setModalOpen] = React.useState(false);
  const [editingTx, setEditingTx] = React.useState<TransactionDto | null>(null);

  const limit = filters.limit ?? DEFAULT_LIMIT;
  const offset = filters.offset ?? 0;

  const queryFilterRecord = React.useMemo(
    () => ({ ...filters, limit, offset }) as Record<string, unknown>,
    [filters, limit, offset],
  );

  const txQuery = useQuery({
    queryKey: queryKeys.transactions(queryFilterRecord),
    queryFn: () => {
      const qs = buildTransactionsQueryString({ ...filters, limit, offset });
      return apiFetch<TransactionListDto>(`/transactions${qs}`);
    },
  });

  const accountsQuery = useQuery({
    queryKey: [...queryKeys.accounts, { includeArchived: true }],
    queryFn: () => apiFetch<AccountDto[]>("/accounts?includeArchived=true"),
  });

  const categoriesQuery = useQuery({
    queryKey: [...queryKeys.categories, { includeArchived: true }],
    queryFn: () => apiFetch<CategoryDto[]>("/categories?includeArchived=true"),
  });

  const envelopesQuery = useQuery({
    queryKey: [...queryKeys.envelopes, { includeArchived: true }],
    queryFn: () => apiFetch<EnvelopeDto[]>("/envelopes?includeArchived=true"),
  });

  const accounts = accountsQuery.data ?? [];
  const categories = categoriesQuery.data ?? [];
  const envelopes = envelopesQuery.data ?? [];

  const handleNewTransaction = () => {
    if (onOpenNewTransaction) {
      onOpenNewTransaction();
      return;
    }
    setEditingTx(null);
    setModalOpen(true);
  };

  const handleRowClick = (tx: TransactionDto) => {
    setEditingTx(tx);
    setModalOpen(true);
  };

  const total = txQuery.data?.total ?? 0;
  const items = txQuery.data?.items ?? [];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-baseline gap-2.5">
          <h1 className="text-[20px] font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
            Transactions
          </h1>
          <span className="text-[13px] text-[var(--text-muted)]">
            {total} entries
          </span>
        </div>
        <Button type="button" variant="primary" onClick={handleNewTransaction}>
          <Plus className="w-4 h-4" />
          New transaction
        </Button>
      </div>

      <FilterBar
        filters={filters}
        onChange={setFilters}
        accounts={accounts}
        categories={categories}
        envelopes={envelopes}
      />

      {txQuery.isLoading ? (
        <div className="rounded-[var(--r-md)] border border-[var(--border)] bg-[var(--bg-surface)] p-4 space-y-3">
          <Skeleton className="h-8 w-full" />
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
        </div>
      ) : txQuery.isError ? (
        <div className="rounded-[var(--r-md)] border border-[var(--border)] bg-[var(--bg-surface)] p-8 text-center space-y-3">
          <p className="text-[13px] text-[var(--negative)]">
            Failed to load transactions.
          </p>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => txQuery.refetch()}
          >
            Retry
          </Button>
        </div>
      ) : (
        <LedgerTable
          items={items}
          total={total}
          limit={limit}
          offset={offset}
          accounts={accounts}
          categories={categories}
          envelopes={envelopes}
          onRowClick={handleRowClick}
          onPageChange={(nextOffset) =>
            setFilters({ ...filters, offset: nextOffset })
          }
        />
      )}

      <TransactionModal
        open={modalOpen}
        onOpenChange={(open) => {
          setModalOpen(open);
          if (!open) setEditingTx(null);
        }}
        transaction={editingTx}
      />
    </div>
  );
}
