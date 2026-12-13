import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  recordExpenseSchema,
  recordIncomeSchema,
  recordTransferSchema,
  updateTransactionSchema,
  type AccountDto,
  type CategoryDto,
  type EnvelopeDto,
  type TransactionDto,
  type TransactionType,
} from "@envel/contracts";
import { Button } from "../../components/ui/Button";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogHeader,
} from "../../components/ui/Dialog";
import { CurrencyInput, Input, Label } from "../../components/ui/Input";
import { SegmentedControl } from "../../components/ui/SegmentedControl";
import { Select } from "../../components/ui/Select";
import { apiFetch, ApiError } from "../../lib/api";
import { parseAmountInput } from "../../lib/format";
import { usePreferences } from "../../lib/preferences";
import { queryKeys } from "../../lib/query-keys";
import { buildCategoryLabelMap, todayDateString } from "./helpers";

export interface TransactionModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  transaction?: TransactionDto | null;
  defaultAccountId?: string;
}

const TYPE_OPTIONS: readonly { value: TransactionType; label: string }[] = [
  { value: "expense", label: "Expense" },
  { value: "income", label: "Income" },
  { value: "transfer", label: "Transfer" },
];

export function TransactionModal({
  open,
  onOpenChange,
  transaction,
  defaultAccountId,
}: TransactionModalProps) {
  const isEditing = Boolean(transaction);
  const queryClient = useQueryClient();
  const { recentEnvSuggestions, addRecentEnvSuggestion } = usePreferences();

  const { data: accounts = [] } = useQuery({
    queryKey: [...queryKeys.accounts, { includeArchived: true }],
    queryFn: () => apiFetch<AccountDto[]>("/accounts?includeArchived=true"),
    enabled: open,
  });

  const { data: categories = [] } = useQuery({
    queryKey: [...queryKeys.categories, { includeArchived: true }],
    queryFn: () => apiFetch<CategoryDto[]>("/categories?includeArchived=true"),
    enabled: open,
  });

  const { data: envelopes = [] } = useQuery({
    queryKey: [...queryKeys.envelopes, { includeArchived: true }],
    queryFn: () => apiFetch<EnvelopeDto[]>("/envelopes?includeArchived=true"),
    enabled: open,
  });

  const activeAccounts = React.useMemo(
    () => accounts.filter((a) => !a.isArchived),
    [accounts],
  );
  const activeEnvelopes = React.useMemo(
    () => envelopes.filter((e) => !e.isArchived),
    [envelopes],
  );
  const categoryLabels = React.useMemo(
    () => buildCategoryLabelMap(categories),
    [categories],
  );

  const [type, setType] = React.useState<TransactionType>("expense");
  const [amountInput, setAmountInput] = React.useState("");
  const [occurredDate, setOccurredDate] = React.useState(todayDateString);
  const [accountId, setAccountId] = React.useState("");
  const [transferAccountId, setTransferAccountId] = React.useState("");
  const [categoryId, setCategoryId] = React.useState("");
  const [envelopeId, setEnvelopeId] = React.useState("");
  const [payee, setPayee] = React.useState("");
  const [memo, setMemo] = React.useState("");
  const [confirmDelete, setConfirmDelete] = React.useState(false);
  const [formError, setFormError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!open) return;
    setConfirmDelete(false);
    setFormError(null);

    if (transaction) {
      setType(transaction.type);
      setAmountInput(String(transaction.amount));
      setOccurredDate(transaction.occurredDate);
      setAccountId(transaction.accountId);
      setTransferAccountId(transaction.transferAccountId ?? "");
      setCategoryId(transaction.categoryId ?? "");
      setEnvelopeId(transaction.envelopeId ?? "");
      setPayee(transaction.payee ?? "");
      setMemo(transaction.memo ?? "");
    } else {
      setType("expense");
      setAmountInput("");
      setOccurredDate(todayDateString());
      setAccountId(defaultAccountId ?? activeAccounts[0]?.id ?? "");
      setTransferAccountId(
        activeAccounts.find(
          (a) => a.id !== (defaultAccountId ?? activeAccounts[0]?.id),
        )?.id ?? "",
      );
      setCategoryId("");
      setEnvelopeId("");
      setPayee("");
      setMemo("");
    }
  }, [open, transaction, defaultAccountId, activeAccounts]);

  // Ensure default account is populated once accounts load for new transactions
  React.useEffect(() => {
    if (!open || isEditing) return;
    if (!accountId && activeAccounts.length > 0) {
      const firstId = defaultAccountId ?? activeAccounts[0]?.id ?? "";
      setAccountId(firstId);
      if (!transferAccountId) {
        const second = activeAccounts.find((a) => a.id !== firstId);
        if (second) setTransferAccountId(second.id);
      }
    }
  }, [
    open,
    isEditing,
    accountId,
    transferAccountId,
    activeAccounts,
    defaultAccountId,
  ]);

  const filteredCategories = React.useMemo(() => {
    if (type === "transfer" || type === "adjustment") return [];
    return categories.filter(
      (c) =>
        c.kind === type &&
        (!c.isArchived || (isEditing && c.id === categoryId)),
    );
  }, [categories, type, isEditing, categoryId]);

  const selectableAccounts = React.useMemo(
    () =>
      accounts.filter(
        (a) =>
          !a.isArchived ||
          (isEditing && (a.id === accountId || a.id === transferAccountId)),
      ),
    [accounts, isEditing, accountId, transferAccountId],
  );

  const selectableToAccounts = React.useMemo(
    () => selectableAccounts.filter((a) => a.id !== accountId),
    [selectableAccounts, accountId],
  );

  const selectableEnvelopes = React.useMemo(
    () =>
      envelopes.filter(
        (e) => !e.isArchived || (isEditing && e.id === envelopeId),
      ),
    [envelopes, isEditing, envelopeId],
  );

  const recentEnvelopes = React.useMemo(() => {
    const byId = new Map(activeEnvelopes.map((e) => [e.id, e]));
    return recentEnvSuggestions
      .map((id) => byId.get(id))
      .filter((e): e is EnvelopeDto => Boolean(e))
      .slice(0, 4);
  }, [recentEnvSuggestions, activeEnvelopes]);

  const invalidateAll = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["workspace"] }),
      queryClient.invalidateQueries({ queryKey: ["transactions"] }),
      queryClient.invalidateQueries({ queryKey: ["accounts"] }),
    ]);
  };

  const saveMutation = useMutation({
    mutationFn: async () => {
      const parsedAmount = parseAmountInput(amountInput);
      if (parsedAmount === null || parsedAmount <= 0) {
        throw new Error("Please enter a valid positive amount.");
      }

      if (isEditing && transaction) {
        const payload = updateTransactionSchema.parse({
          accountId,
          occurredDate,
          amount: parsedAmount,
          memo: memo.trim() ? memo.trim() : null,
          ...(type === "transfer"
            ? {
                transferAccountId,
                categoryId: null,
                envelopeId: null,
                payee: null,
              }
            : type === "adjustment"
              ? {
                  categoryId: null,
                  envelopeId: null,
                  transferAccountId: null,
                  payee: payee.trim() ? payee.trim() : null,
                }
              : type === "income"
                ? {
                    categoryId: categoryId || null,
                    envelopeId: null,
                    transferAccountId: null,
                    payee: payee.trim() ? payee.trim() : null,
                  }
                : {
                    categoryId: categoryId || null,
                    envelopeId: envelopeId || null,
                    transferAccountId: null,
                    payee: payee.trim() ? payee.trim() : null,
                  }),
        });

        return apiFetch<TransactionDto>(`/transactions/${transaction.id}`, {
          method: "PATCH",
          body: JSON.stringify(payload),
        });
      }

      if (type === "expense") {
        const payload = recordExpenseSchema.parse({
          accountId,
          categoryId,
          envelopeId,
          amount: parsedAmount,
          occurredDate,
          payee: payee.trim() ? payee.trim() : null,
          memo: memo.trim() ? memo.trim() : null,
        });
        return apiFetch<TransactionDto>("/transactions/expense", {
          method: "POST",
          body: JSON.stringify(payload),
        });
      }

      if (type === "income") {
        const payload = recordIncomeSchema.parse({
          accountId,
          categoryId: categoryId || null,
          amount: parsedAmount,
          occurredDate,
          payee: payee.trim() ? payee.trim() : null,
          memo: memo.trim() ? memo.trim() : null,
        });
        return apiFetch<TransactionDto>("/transactions/income", {
          method: "POST",
          body: JSON.stringify(payload),
        });
      }

      const payload = recordTransferSchema.parse({
        accountId,
        transferAccountId,
        amount: parsedAmount,
        occurredDate,
        memo: memo.trim() ? memo.trim() : null,
      });
      return apiFetch<TransactionDto>("/transactions/transfer", {
        method: "POST",
        body: JSON.stringify(payload),
      });
    },
    onSuccess: async () => {
      if (type === "expense" && envelopeId) {
        addRecentEnvSuggestion(envelopeId);
      }
      await invalidateAll();
      toast.success(isEditing ? "Transaction updated" : "Transaction recorded");
      onOpenChange(false);
    },
    onError: (err: unknown) => {
      const msg =
        err instanceof ApiError
          ? err.message
          : err instanceof Error
            ? err.message
            : "Failed to save transaction";
      setFormError(msg);
      toast.error(msg);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async () => {
      if (!transaction) return;
      await apiFetch<void>(`/transactions/${transaction.id}`, {
        method: "DELETE",
      });
    },
    onSuccess: async () => {
      await invalidateAll();
      toast.success("Transaction deleted");
      onOpenChange(false);
    },
    onError: (err: unknown) => {
      const msg =
        err instanceof ApiError ? err.message : "Failed to delete transaction";
      toast.error(msg);
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    saveMutation.mutate();
  };

  const isBusy = saveMutation.isPending || deleteMutation.isPending;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="md">
        <DialogHeader
          title={isEditing ? "Edit transaction" : "New transaction"}
          description={
            isEditing
              ? "Update transaction details or remove this entry."
              : "Record an expense, income, or account transfer."
          }
        />

        <form onSubmit={handleSubmit}>
          <DialogBody>
            <div>
              <Label>Type</Label>
              {type === "adjustment" ? (
                <div className="rounded-md border border-[var(--border)] bg-[var(--bg-well)] px-3 py-2 text-xs text-[var(--text-secondary)]">
                  Balance Adjustment (
                  {transaction?.adjustmentDirection === "outflow"
                    ? "Outflow from RTA"
                    : "Inflow to RTA"}
                  )
                </div>
              ) : (
                <div
                  className={
                    isEditing ? "pointer-events-none opacity-60" : undefined
                  }
                  aria-disabled={isEditing || undefined}
                >
                  <SegmentedControl
                    options={TYPE_OPTIONS}
                    value={type}
                    onChange={(next) => {
                      if (isEditing) return;
                      setType(next);
                      setCategoryId("");
                      if (next !== "expense") setEnvelopeId("");
                      setFormError(null);
                    }}
                  />
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <Label htmlFor="tx-amount">Amount (IDR)</Label>
                <CurrencyInput
                  id="tx-amount"
                  value={amountInput}
                  onChange={(e) => setAmountInput(e.target.value)}
                  required
                  autoFocus
                />
              </div>
              <div>
                <Label htmlFor="tx-date">Date</Label>
                <Input
                  id="tx-date"
                  type="date"
                  value={occurredDate}
                  onChange={(e) => setOccurredDate(e.target.value)}
                  required
                />
              </div>
            </div>

            <div
              className={
                type === "transfer"
                  ? "grid grid-cols-1 sm:grid-cols-2 gap-3"
                  : undefined
              }
            >
              <div>
                <Label htmlFor="tx-account">
                  {type === "transfer" ? "From account" : "Account"}
                </Label>
                <Select
                  id="tx-account"
                  value={accountId}
                  onChange={(e) => setAccountId(e.target.value)}
                  required
                >
                  <option value="" disabled>
                    Select account...
                  </option>
                  {selectableAccounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </Select>
              </div>

              {type === "transfer" && (
                <div>
                  <Label htmlFor="tx-to-account">To account</Label>
                  <Select
                    id="tx-to-account"
                    value={transferAccountId}
                    onChange={(e) => setTransferAccountId(e.target.value)}
                    required
                  >
                    <option value="" disabled>
                      Select destination...
                    </option>
                    {selectableToAccounts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </Select>
                </div>
              )}
            </div>

            {type !== "transfer" && type !== "adjustment" && (
              <div>
                <Label htmlFor="tx-category">
                  Category{type === "income" ? " (optional)" : ""}
                </Label>
                <Select
                  id="tx-category"
                  value={categoryId}
                  onChange={(e) => setCategoryId(e.target.value)}
                  required={type === "expense"}
                >
                  <option value="">
                    {type === "income" ? "No category" : "Select category..."}
                  </option>
                  {filteredCategories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {categoryLabels.get(c.id) ?? c.name}
                    </option>
                  ))}
                </Select>
              </div>
            )}

            {type === "expense" && (
              <div>
                <Label htmlFor="tx-envelope">Envelope</Label>
                <Select
                  id="tx-envelope"
                  value={envelopeId}
                  onChange={(e) => setEnvelopeId(e.target.value)}
                  required
                >
                  <option value="" disabled>
                    Select envelope...
                  </option>
                  {selectableEnvelopes.map((env) => (
                    <option key={env.id} value={env.id}>
                      {env.name}
                    </option>
                  ))}
                </Select>

                {recentEnvelopes.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 mt-2">
                    <span className="text-[11px] text-[var(--text-muted)] mr-0.5">
                      Recent:
                    </span>
                    {recentEnvelopes.map((env) => (
                      <button
                        key={env.id}
                        type="button"
                        onClick={() => setEnvelopeId(env.id)}
                        className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11.5px] border transition-colors cursor-pointer ${
                          envelopeId === env.id
                            ? "border-[var(--border-strong)] bg-[var(--bg-hover)] text-[var(--text-primary)] font-medium"
                            : "border-[var(--border)] bg-[var(--bg-well)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
                        }`}
                      >
                        <span
                          className="w-1.5 h-1.5 rounded-full shrink-0"
                          style={{ backgroundColor: env.color ?? undefined }}
                        />
                        {env.name}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {type === "income" && (
              <div className="rounded-[var(--r-sm)] border border-[var(--border-subtle)] bg-[var(--bg-well)] px-3 py-2 text-[12.5px] text-[var(--text-secondary)]">
                Income flows into Ready to Assign first.
              </div>
            )}

            {type !== "transfer" && (
              <div>
                <Label htmlFor="tx-payee">Payee</Label>
                <Input
                  id="tx-payee"
                  type="text"
                  value={payee}
                  onChange={(e) => setPayee(e.target.value)}
                  placeholder="e.g. Kopi Kenangan, Tokopedia"
                />
              </div>
            )}

            <div>
              <Label htmlFor="tx-memo">Memo (optional)</Label>
              <Input
                id="tx-memo"
                type="text"
                value={memo}
                onChange={(e) => setMemo(e.target.value)}
                placeholder="Notes..."
              />
            </div>

            {formError && (
              <p className="text-[12.5px] text-[var(--negative)]">
                {formError}
              </p>
            )}
          </DialogBody>

          <DialogFooter className="justify-between">
            <div>
              {isEditing &&
                (confirmDelete ? (
                  <div className="flex items-center gap-1.5">
                    <Button
                      type="button"
                      variant="danger"
                      size="sm"
                      disabled={isBusy}
                      onClick={() => deleteMutation.mutate()}
                    >
                      Confirm delete
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={isBusy}
                      onClick={() => setConfirmDelete(false)}
                    >
                      Cancel
                    </Button>
                  </div>
                ) : (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={isBusy}
                    onClick={() => setConfirmDelete(true)}
                    className="text-[var(--negative)] hover:text-[var(--negative)]"
                  >
                    Delete
                  </Button>
                ))}
            </div>

            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="secondary"
                disabled={isBusy}
                onClick={() => onOpenChange(false)}
              >
                Cancel
              </Button>
              <Button type="submit" variant="primary" disabled={isBusy}>
                {saveMutation.isPending
                  ? "Saving..."
                  : isEditing
                    ? "Save changes"
                    : "Record transaction"}
              </Button>
            </div>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
