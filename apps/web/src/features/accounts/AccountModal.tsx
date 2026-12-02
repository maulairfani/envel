import * as React from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import type {
  AccountBalanceDto,
  AccountDto,
  AccountType,
} from "@envel/contracts";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogBody,
  DialogFooter,
} from "../../components/ui/Dialog";
import { Button } from "../../components/ui/Button";
import { Input, CurrencyInput, Label } from "../../components/ui/Input";
import { Select } from "../../components/ui/Select";
import { apiFetch, ApiError } from "../../lib/api";
import { parseAmountInput } from "../../lib/format";
import { queryKeys } from "../../lib/query-keys";

export interface AccountModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  account?: AccountDto | AccountBalanceDto | null;
  period?: string;
}

function getDefaultOpeningDate(period?: string): string {
  const today = new Date().toISOString().slice(0, 10);
  if (!period || today.startsWith(period)) {
    return today;
  }
  return `${period}-01`;
}

export function AccountModal({
  open,
  onOpenChange,
  account,
  period,
}: AccountModalProps) {
  const isEditing = Boolean(account);
  const queryClient = useQueryClient();

  const [name, setName] = React.useState("");
  const [type, setType] = React.useState<AccountType>("bank");
  const [openingBalanceRaw, setOpeningBalanceRaw] = React.useState("");
  const [openingBalanceDate, setOpeningBalanceDate] = React.useState(() =>
    getDefaultOpeningDate(period),
  );
  const [confirmArchive, setConfirmArchive] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (open) {
      setName(account?.name ?? "");
      setType(account?.type ?? "bank");
      setOpeningBalanceRaw("");
      setOpeningBalanceDate(getDefaultOpeningDate(period));
      setConfirmArchive(false);
      setError(null);
    }
  }, [open, account, period]);

  const invalidateAll = React.useCallback(
    async (withTransactions = false) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["workspace"] }),
        queryClient.invalidateQueries({ queryKey: queryKeys.accounts }),
        ...(withTransactions
          ? [queryClient.invalidateQueries({ queryKey: ["transactions"] })]
          : []),
      ]);
    },
    [queryClient],
  );

  const createMutation = useMutation({
    mutationFn: async () => {
      const trimmedName = name.trim();
      if (!trimmedName) {
        throw new Error("Account name is required");
      }

      let openingBalance: number | undefined;
      if (openingBalanceRaw.trim() !== "") {
        const parsed = parseAmountInput(openingBalanceRaw);
        if (parsed === null || parsed < 0) {
          throw new Error(
            "Opening balance must be a valid non-negative integer",
          );
        }
        if (parsed > 0) {
          openingBalance = parsed;
        }
      }

      const payload: Record<string, unknown> = {
        name: trimmedName,
        type,
      };
      if (openingBalance !== undefined && openingBalance > 0) {
        payload.openingBalance = openingBalance;
        payload.openingBalanceDate = openingBalanceDate;
      }

      const res = await apiFetch<AccountDto>("/accounts", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      return { res, hadOpening: Boolean(openingBalance && openingBalance > 0) };
    },
    onSuccess: async ({ hadOpening }) => {
      await invalidateAll(hadOpening);
      toast.success("Account created");
      onOpenChange(false);
    },
    onError: (err) => {
      const msg =
        err instanceof ApiError || err instanceof Error
          ? err.message
          : "Failed to create account";
      setError(msg);
      toast.error(msg);
    },
  });

  const updateMutation = useMutation({
    mutationFn: async () => {
      if (!account) return;
      const trimmedName = name.trim();
      if (!trimmedName) {
        throw new Error("Account name is required");
      }
      await apiFetch<AccountDto>(`/accounts/${account.id}`, {
        method: "PATCH",
        body: JSON.stringify({ name: trimmedName, type }),
      });
    },
    onSuccess: async () => {
      await invalidateAll(false);
      toast.success("Account updated");
      onOpenChange(false);
    },
    onError: (err) => {
      const msg =
        err instanceof ApiError || err instanceof Error
          ? err.message
          : "Failed to update account";
      setError(msg);
      toast.error(msg);
    },
  });

  const archiveMutation = useMutation({
    mutationFn: async () => {
      if (!account) return;
      await apiFetch<AccountDto>(`/accounts/${account.id}/archive`, {
        method: "POST",
        body: JSON.stringify({ archived: true }),
      });
    },
    onSuccess: async () => {
      await invalidateAll(false);
      toast.success("Account archived");
      onOpenChange(false);
    },
    onError: (err) => {
      const msg =
        err instanceof ApiError || err instanceof Error
          ? err.message
          : "Failed to archive account";
      setError(msg);
      toast.error(msg);
    },
  });

  const isPending =
    createMutation.isPending ||
    updateMutation.isPending ||
    archiveMutation.isPending;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (isEditing) {
      updateMutation.mutate();
    } else {
      createMutation.mutate();
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[420px]">
        <DialogHeader
          title={isEditing ? "Edit account" : "Add account"}
          description={
            isEditing
              ? "Update account name or type, or archive it."
              : "Track cash, bank, or e-wallet balances."
          }
        />
        <form onSubmit={handleSubmit}>
          <DialogBody className="space-y-4">
            {error && (
              <div className="rounded-md border border-[var(--negative)]/30 bg-[var(--negative)]/10 px-3 py-2 text-xs text-[var(--negative)]">
                {error}
              </div>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="account-name">Account name</Label>
              <Input
                id="account-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Bank Mandiri, OVO"
                autoFocus
                disabled={isPending}
              />
            </div>

            <div
              className={isEditing ? "space-y-1.5" : "grid grid-cols-2 gap-3"}
            >
              <div className="space-y-1.5">
                <Label htmlFor="account-type">Type</Label>
                <Select
                  id="account-type"
                  value={type}
                  onChange={(e) => setType(e.target.value as AccountType)}
                  disabled={isPending}
                >
                  <option value="bank">Bank</option>
                  <option value="ewallet">E-Wallet</option>
                  <option value="cash">Cash</option>
                </Select>
              </div>

              {!isEditing && (
                <div className="space-y-1.5">
                  <Label htmlFor="account-opening">Opening balance (IDR)</Label>
                  <CurrencyInput
                    id="account-opening"
                    value={openingBalanceRaw}
                    onChange={(e) => setOpeningBalanceRaw(e.target.value)}
                    placeholder="0"
                    disabled={isPending}
                  />
                </div>
              )}
            </div>

            {!isEditing && openingBalanceRaw.trim() !== "" && (
              <div className="space-y-1.5">
                <Label htmlFor="account-opening-date">
                  Opening balance date
                </Label>
                <Input
                  id="account-opening-date"
                  type="date"
                  value={openingBalanceDate}
                  onChange={(e) => setOpeningBalanceDate(e.target.value)}
                  disabled={isPending}
                />
              </div>
            )}

            {!isEditing && (
              <p className="text-xs text-[var(--text-muted)]">
                A non-zero opening balance records an initial income entry into
                Ready to Assign.
              </p>
            )}
          </DialogBody>

          <DialogFooter className="justify-between">
            {isEditing ? (
              confirmArchive ? (
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="danger"
                    size="sm"
                    onClick={() => archiveMutation.mutate()}
                    disabled={isPending}
                  >
                    {archiveMutation.isPending
                      ? "Archiving..."
                      : "Confirm archive"}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setConfirmArchive(false)}
                    disabled={isPending}
                  >
                    Cancel
                  </Button>
                </div>
              ) : (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="text-[var(--negative)] hover:text-[var(--negative)]"
                  onClick={() => setConfirmArchive(true)}
                  disabled={isPending}
                >
                  Archive
                </Button>
              )
            ) : (
              <div />
            )}

            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="secondary"
                onClick={() => onOpenChange(false)}
                disabled={isPending}
              >
                Cancel
              </Button>
              <Button type="submit" variant="primary" disabled={isPending}>
                {isPending
                  ? "Saving..."
                  : isEditing
                    ? "Save changes"
                    : "Create account"}
              </Button>
            </div>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
