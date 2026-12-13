import { Search } from "lucide-react";
import type { AccountDto, CategoryDto, EnvelopeDto } from "@envel/contracts";
import { Button } from "../../components/ui/Button";
import { Input } from "../../components/ui/Input";
import { Select } from "../../components/ui/Select";
import { buildCategoryLabelMap, type TransactionFilters } from "./helpers";

export interface FilterBarProps {
  filters: TransactionFilters;
  onChange: (next: TransactionFilters) => void;
  accounts: AccountDto[];
  categories: CategoryDto[];
  envelopes: EnvelopeDto[];
}

export function FilterBar({
  filters,
  onChange,
  accounts,
  categories,
  envelopes,
}: FilterBarProps) {
  const categoryLabels = buildCategoryLabelMap(categories);

  const hasFilters = Boolean(
    filters.search ||
      filters.type ||
      filters.accountId ||
      filters.categoryId ||
      filters.envelopeId ||
      filters.fromDate ||
      filters.toDate,
  );

  const update = (patch: Partial<TransactionFilters>) => {
    onChange({
      ...filters,
      ...patch,
      offset: 0,
    });
  };

  const reset = () => {
    onChange({
      limit: filters.limit ?? 50,
      offset: 0,
    });
  };

  const activeAccounts = accounts.filter((a) => !a.isArchived);
  const archivedAccounts = accounts.filter((a) => a.isArchived);

  const activeCategories = categories.filter((c) => !c.isArchived);
  const archivedCategories = categories.filter((c) => c.isArchived);

  const activeEnvelopes = envelopes.filter((e) => !e.isArchived);
  const archivedEnvelopes = envelopes.filter((e) => e.isArchived);

  return (
    <div className="space-y-2 mb-3.5">
      <div className="grid grid-cols-2 lg:grid-cols-[1.5fr_1fr_1fr_1fr_1fr_auto] gap-2">
        <div className="relative col-span-2 lg:col-span-1">
          <Search
            className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <Input
            type="text"
            value={filters.search ?? ""}
            onChange={(e) => update({ search: e.target.value })}
            placeholder="Search payee or memo..."
            aria-label="Search transactions"
            className="pl-8"
          />
        </div>

        <Select
          aria-label="Filter by type"
          value={filters.type ?? ""}
          onChange={(e) =>
            update({
              type: (e.target.value || "") as TransactionFilters["type"],
            })
          }
        >
          <option value="">All types</option>
          <option value="expense">Expense</option>
          <option value="income">Income</option>
          <option value="transfer">Transfer</option>
          <option value="adjustment">Adjustment</option>
        </Select>

        <Select
          aria-label="Filter by account"
          value={filters.accountId ?? ""}
          onChange={(e) => update({ accountId: e.target.value || undefined })}
        >
          <option value="">All accounts</option>
          {activeAccounts.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
          {archivedAccounts.length > 0 && (
            <optgroup label="Archived">
              {archivedAccounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </optgroup>
          )}
        </Select>

        <Select
          aria-label="Filter by category"
          value={filters.categoryId ?? ""}
          onChange={(e) => update({ categoryId: e.target.value || undefined })}
        >
          <option value="">All categories</option>
          {activeCategories.map((c) => (
            <option key={c.id} value={c.id}>
              {categoryLabels.get(c.id) ?? c.name}
            </option>
          ))}
          {archivedCategories.length > 0 && (
            <optgroup label="Archived">
              {archivedCategories.map((c) => (
                <option key={c.id} value={c.id}>
                  {categoryLabels.get(c.id) ?? c.name}
                </option>
              ))}
            </optgroup>
          )}
        </Select>

        <Select
          aria-label="Filter by envelope"
          value={filters.envelopeId ?? ""}
          onChange={(e) => update({ envelopeId: e.target.value || undefined })}
        >
          <option value="">All envelopes</option>
          {activeEnvelopes.map((env) => (
            <option key={env.id} value={env.id}>
              {env.name}
            </option>
          ))}
          {archivedEnvelopes.length > 0 && (
            <optgroup label="Archived">
              {archivedEnvelopes.map((env) => (
                <option key={env.id} value={env.id}>
                  {env.name}
                </option>
              ))}
            </optgroup>
          )}
        </Select>

        <Button
          type="button"
          variant="ghost"
          disabled={!hasFilters}
          onClick={reset}
          className={!hasFilters ? "opacity-40 cursor-default" : ""}
        >
          Clear
        </Button>
      </div>

      {(filters.fromDate || filters.toDate) && (
        <div className="flex flex-wrap items-center gap-2 text-[12px] text-[var(--text-muted)]">
          <span>Date range:</span>
          <Input
            type="date"
            aria-label="From date"
            value={filters.fromDate ?? ""}
            onChange={(e) => update({ fromDate: e.target.value || undefined })}
            className="w-auto h-7 text-[12px] px-2"
          />
          <span>to</span>
          <Input
            type="date"
            aria-label="To date"
            value={filters.toDate ?? ""}
            onChange={(e) => update({ toDate: e.target.value || undefined })}
            className="w-auto h-7 text-[12px] px-2"
          />
        </div>
      )}
    </div>
  );
}
