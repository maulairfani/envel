import type { CategoryDto, TransactionType } from "@envel/contracts";

export interface TransactionFilters {
  search?: string;
  type?: TransactionType | "";
  accountId?: string;
  categoryId?: string;
  envelopeId?: string;
  fromDate?: string;
  toDate?: string;
  limit?: number;
  offset?: number;
}

export function todayDateString(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function buildCategoryLabelMap(
  categories: CategoryDto[],
): Map<string, string> {
  const byId = new Map(categories.map((c) => [c.id, c]));
  const labels = new Map<string, string>();
  for (const cat of categories) {
    if (cat.parentId) {
      const parent = byId.get(cat.parentId);
      labels.set(cat.id, parent ? `${parent.name} / ${cat.name}` : cat.name);
    } else {
      labels.set(cat.id, cat.name);
    }
  }
  return labels;
}

export function buildTransactionsQueryString(
  filters: TransactionFilters,
): string {
  const params = new URLSearchParams();
  if (filters.search?.trim()) params.set("search", filters.search.trim());
  if (filters.type) params.set("type", filters.type);
  if (filters.accountId) params.set("accountId", filters.accountId);
  if (filters.categoryId) params.set("categoryId", filters.categoryId);
  if (filters.envelopeId) params.set("envelopeId", filters.envelopeId);
  if (filters.fromDate) params.set("fromDate", filters.fromDate);
  if (filters.toDate) params.set("toDate", filters.toDate);
  if (filters.limit !== undefined) params.set("limit", String(filters.limit));
  if (filters.offset !== undefined)
    params.set("offset", String(filters.offset));
  const qs = params.toString();
  return qs ? `?${qs}` : "";
}
