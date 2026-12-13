import type {
  AccountDto,
  CategoryDto,
  EnvelopeDto,
  TransactionDto,
} from "@envel/contracts";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { formatIDR } from "../../lib/format";
import { buildCategoryLabelMap } from "./helpers";

export interface LedgerTableProps {
  items: TransactionDto[];
  total: number;
  limit: number;
  offset: number;
  accounts: AccountDto[];
  categories: CategoryDto[];
  envelopes: EnvelopeDto[];
  onRowClick: (tx: TransactionDto) => void;
  onPageChange: (nextOffset: number) => void;
}

export function LedgerTable({
  items,
  total,
  limit,
  offset,
  accounts,
  categories,
  envelopes,
  onRowClick,
  onPageChange,
}: LedgerTableProps) {
  const accountMap = new Map(accounts.map((a) => [a.id, a]));
  const envelopeMap = new Map(envelopes.map((e) => [e.id, e]));
  const categoryLabels = buildCategoryLabelMap(categories);

  const getAccountName = (id: string | null) =>
    id ? (accountMap.get(id)?.name ?? "Unknown") : "Unknown";

  const start = total === 0 ? 0 : offset + 1;
  const end = Math.min(offset + items.length, total);
  const hasPrev = offset > 0;
  const hasNext = offset + items.length < total;

  return (
    <div className="rounded-[var(--r-md)] border border-[var(--border)] bg-[var(--bg-surface)] overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full border-collapse">
          <thead>
            <tr>
              <th className="text-left text-[11px] font-semibold uppercase tracking-[0.05em] text-[var(--text-muted)] px-3.5 py-2.5 border-b border-[var(--border)] bg-[var(--bg-well)] whitespace-nowrap">
                Date
              </th>
              <th className="text-left text-[11px] font-semibold uppercase tracking-[0.05em] text-[var(--text-muted)] px-3.5 py-2.5 border-b border-[var(--border)] bg-[var(--bg-well)]">
                Payee
              </th>
              <th className="text-left text-[11px] font-semibold uppercase tracking-[0.05em] text-[var(--text-muted)] px-3.5 py-2.5 border-b border-[var(--border)] bg-[var(--bg-well)] whitespace-nowrap">
                Account
              </th>
              <th className="text-left text-[11px] font-semibold uppercase tracking-[0.05em] text-[var(--text-muted)] px-3.5 py-2.5 border-b border-[var(--border)] bg-[var(--bg-well)]">
                Category
              </th>
              <th className="text-left text-[11px] font-semibold uppercase tracking-[0.05em] text-[var(--text-muted)] px-3.5 py-2.5 border-b border-[var(--border)] bg-[var(--bg-well)]">
                Envelope
              </th>
              <th className="text-right text-[11px] font-semibold uppercase tracking-[0.05em] text-[var(--text-muted)] px-3.5 py-2.5 border-b border-[var(--border)] bg-[var(--bg-well)] whitespace-nowrap">
                Amount
              </th>
            </tr>
          </thead>
          <tbody>
            {items.length === 0 ? (
              <tr>
                <td
                  colSpan={6}
                  className="text-center py-10 px-4 text-[13px] text-[var(--text-muted)]"
                >
                  No matching transactions.
                </td>
              </tr>
            ) : (
              items.map((tx) => {
                const accountText =
                  tx.type === "transfer"
                    ? `${getAccountName(tx.accountId)} → ${getAccountName(tx.transferAccountId)}`
                    : getAccountName(tx.accountId);

                const env = tx.envelopeId
                  ? envelopeMap.get(tx.envelopeId)
                  : undefined;

                const catLabel = tx.categoryId
                  ? (categoryLabels.get(tx.categoryId) ?? "Unknown")
                  : null;

                return (
                  <tr
                    key={tx.id}
                    onClick={() => onRowClick(tx)}
                    className="cursor-pointer transition-colors hover:bg-[var(--bg-hover)] border-b border-[var(--border-subtle)] last:border-b-0"
                  >
                    <td className="px-3.5 py-2.5 text-[13px] mono amount text-[var(--text-muted)] whitespace-nowrap align-middle">
                      {tx.occurredDate}
                    </td>
                    <td className="px-3.5 py-2.5 text-[13px] align-middle">
                      <div className="font-medium text-[var(--text-primary)]">
                        {tx.payee ||
                          (tx.type === "transfer"
                            ? "Account Transfer"
                            : tx.type === "adjustment"
                              ? "Balance Adjustment"
                              : "Untitled")}
                      </div>
                      {tx.memo && (
                        <div className="text-[12px] text-[var(--text-muted)] truncate max-w-[260px]">
                          {tx.memo}
                        </div>
                      )}
                    </td>
                    <td className="px-3.5 py-2.5 text-[13px] text-[var(--text-secondary)] whitespace-nowrap align-middle">
                      {accountText}
                    </td>
                    <td className="px-3.5 py-2.5 text-[13px] align-middle">
                      {catLabel ? (
                        <span className="text-[var(--text-secondary)]">
                          {catLabel}
                        </span>
                      ) : tx.type === "transfer" ? (
                        <Badge variant="neutral">Transfer</Badge>
                      ) : tx.type === "adjustment" ? (
                        <Badge variant="neutral">Adjustment</Badge>
                      ) : (
                        <span className="text-[var(--text-muted)]">—</span>
                      )}
                    </td>
                    <td className="px-3.5 py-2.5 text-[13px] align-middle">
                      {env ? (
                        <span className="inline-flex items-center gap-1.5 text-[12.5px] text-[var(--text-secondary)]">
                          <span
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{ backgroundColor: env.color ?? undefined }}
                          />
                          {env.name}
                        </span>
                      ) : tx.type === "income" || tx.type === "adjustment" ? (
                        <span className="text-[var(--text-muted)]">
                          Ready to Assign
                        </span>
                      ) : (
                        <span className="text-[var(--text-muted)]">—</span>
                      )}
                    </td>
                    <td className="px-3.5 py-2.5 text-[13px] text-right whitespace-nowrap align-middle">
                      {tx.type === "income" ||
                      (tx.type === "adjustment" &&
                        tx.adjustmentDirection === "inflow") ? (
                        <span className="amount mono font-semibold text-[var(--positive)]">
                          {formatIDR(tx.amount, { signed: true })}
                        </span>
                      ) : tx.type === "expense" ||
                        (tx.type === "adjustment" &&
                          tx.adjustmentDirection === "outflow") ? (
                        <span className="amount mono font-medium text-[var(--text-primary)]">
                          {formatIDR(-tx.amount)}
                        </span>
                      ) : (
                        <span className="amount mono text-[var(--text-secondary)]">
                          {formatIDR(tx.amount)}
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {total > 0 && (
        <div className="flex items-center justify-between px-4 py-2.5 border-t border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[12px] text-[var(--text-muted)]">
          <span>
            Showing {start}–{end} of {total}
          </span>
          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={!hasPrev}
              onClick={() => onPageChange(Math.max(0, offset - limit))}
            >
              Previous
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={!hasNext}
              onClick={() => onPageChange(offset + limit)}
            >
              Next
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
