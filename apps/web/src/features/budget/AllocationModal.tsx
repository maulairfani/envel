import * as React from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  assignToEnvelopeSchema,
  moveBetweenEnvelopesSchema,
  withdrawToRtaSchema,
  type MonthlyEnvelopeSummaryDto,
  type WorkspaceSnapshotDto,
} from "@envel/contracts";
import { toast } from "sonner";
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
import {
  formatIDR,
  formatMonthLabel,
  parseAmountInput,
} from "../../lib/format";
import { queryKeys } from "../../lib/query-keys";

export type AllocationMode = "assign" | "move" | "withdraw";

export interface AllocationModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  period: string;
  cycleRange?: string;
  workspace: WorkspaceSnapshotDto;
  initialMode?: AllocationMode;
  initialEnvelopeId?: string;
  initialAmount?: string;
}

export function AllocationModal({
  open,
  onOpenChange,
  period,
  cycleRange,
  workspace,
  initialMode = "assign",
  initialEnvelopeId = "",
  initialAmount = "",
}: AllocationModalProps) {
  const queryClient = useQueryClient();
  const activeEnvs = React.useMemo(
    () => workspace.envelopes.filter((e) => !e.isArchived),
    [workspace.envelopes],
  );

  const [mode, setMode] = React.useState<AllocationMode>(initialMode);
  const [fromId, setFromId] = React.useState<string>("");
  const [toId, setToId] = React.useState<string>("");
  const [amountRaw, setAmountRaw] = React.useState<string>("");
  const [memo, setMemo] = React.useState<string>("");
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!open) return;
    setErrorMsg(null);
    setMode(initialMode);
    setMemo("");

    const firstId = activeEnvs[0]?.id ?? "";
    const targetEnv = activeEnvs.find((e) => e.id === initialEnvelopeId);

    if (initialMode === "assign") {
      setToId(initialEnvelopeId || firstId);
      setFromId(firstId);
      setAmountRaw(initialAmount);
    } else if (initialMode === "withdraw") {
      setFromId(initialEnvelopeId || firstId);
      setToId(firstId);
      setAmountRaw(initialAmount);
    } else {
      // move
      if (targetEnv && targetEnv.available < 0) {
        setToId(targetEnv.id);
        const donor = activeEnvs.find(
          (e) => e.id !== targetEnv.id && e.available > 0,
        );
        setFromId(donor?.id ?? firstId);
        setAmountRaw(initialAmount || String(Math.abs(targetEnv.available)));
      } else {
        setFromId(initialEnvelopeId || firstId);
        const other = activeEnvs.find(
          (e) => e.id !== (initialEnvelopeId || firstId),
        );
        setToId(other?.id ?? firstId);
        setAmountRaw(initialAmount);
      }
    }
  }, [open, initialMode, initialEnvelopeId, initialAmount, activeEnvs]);

  const contextEnv: MonthlyEnvelopeSummaryDto | undefined =
    React.useMemo(() => {
      const id = mode === "withdraw" ? fromId : toId;
      return activeEnvs.find((e) => e.id === id);
    }, [activeEnvs, mode, fromId, toId]);

  const quickChips = React.useMemo(() => {
    const chips: { label: string; value: number }[] = [];
    if (mode === "assign" && workspace.readyToAssign > 0) {
      chips.push({
        label: `Assign all RTA (${formatIDR(workspace.readyToAssign)})`,
        value: workspace.readyToAssign,
      });
    }
    if (contextEnv && contextEnv.available < 0) {
      chips.push({
        label: `Cover overspending (${formatIDR(Math.abs(contextEnv.available))})`,
        value: Math.abs(contextEnv.available),
      });
    }
    if (
      contextEnv &&
      contextEnv.targetAmount &&
      contextEnv.targetType === "spend_monthly"
    ) {
      const needed =
        contextEnv.targetAmount - (contextEnv.rollover + contextEnv.assigned);
      if (needed > 0) {
        chips.push({
          label: `Fund target (+${formatIDR(needed)})`,
          value: needed,
        });
      }
    }
    if (mode === "withdraw" && contextEnv && contextEnv.available > 0) {
      chips.push({
        label: `Withdraw all (${formatIDR(contextEnv.available)})`,
        value: contextEnv.available,
      });
    }
    return chips;
  }, [mode, workspace.readyToAssign, contextEnv]);

  const mutation = useMutation({
    mutationFn: async () => {
      const amount = parseAmountInput(amountRaw);
      if (!amount || amount <= 0) {
        throw new Error("Enter a valid positive amount");
      }

      const trimmedMemo = memo.trim() || null;

      if (mode === "assign") {
        const parsed = assignToEnvelopeSchema.safeParse({
          period,
          toEnvelopeId: toId,
          amount,
          memo: trimmedMemo,
        });
        if (!parsed.success) {
          throw new Error(parsed.error.issues[0]?.message ?? "Invalid input");
        }
        return apiFetch("/allocations/assign", {
          method: "POST",
          body: JSON.stringify(parsed.data),
        });
      }

      if (mode === "move") {
        const parsed = moveBetweenEnvelopesSchema.safeParse({
          period,
          fromEnvelopeId: fromId,
          toEnvelopeId: toId,
          amount,
          memo: trimmedMemo,
        });
        if (!parsed.success) {
          throw new Error(parsed.error.issues[0]?.message ?? "Invalid input");
        }
        return apiFetch("/allocations/move", {
          method: "POST",
          body: JSON.stringify(parsed.data),
        });
      }

      const parsed = withdrawToRtaSchema.safeParse({
        period,
        fromEnvelopeId: fromId,
        amount,
        memo: trimmedMemo,
      });
      if (!parsed.success) {
        throw new Error(parsed.error.issues[0]?.message ?? "Invalid input");
      }
      return apiFetch("/allocations/withdraw", {
        method: "POST",
        body: JSON.stringify(parsed.data),
      });
    },
    onMutate: async () => {
      const amount = parseAmountInput(amountRaw);
      if (!amount || amount <= 0) return;

      await queryClient.cancelQueries({
        queryKey: queryKeys.workspace(period),
      });
      const previous = queryClient.getQueryData<WorkspaceSnapshotDto>(
        queryKeys.workspace(period),
      );
      if (!previous) return { previous };

      const next: WorkspaceSnapshotDto = {
        ...previous,
        readyToAssign:
          mode === "assign"
            ? previous.readyToAssign - amount
            : mode === "withdraw"
              ? previous.readyToAssign + amount
              : previous.readyToAssign,
        envelopes: previous.envelopes.map((env) => {
          if (mode === "assign" && env.id === toId) {
            return {
              ...env,
              assigned: env.assigned + amount,
              available: env.available + amount,
            };
          }
          if (mode === "withdraw" && env.id === fromId) {
            return {
              ...env,
              assigned: env.assigned - amount,
              available: env.available - amount,
            };
          }
          if (mode === "move") {
            if (env.id === fromId) {
              return {
                ...env,
                assigned: env.assigned - amount,
                available: env.available - amount,
              };
            }
            if (env.id === toId) {
              return {
                ...env,
                assigned: env.assigned + amount,
                available: env.available + amount,
              };
            }
          }
          return env;
        }),
      };

      queryClient.setQueryData(queryKeys.workspace(period), next);
      return { previous };
    },
    onError: (err, _vars, context) => {
      if (context?.previous) {
        queryClient.setQueryData(queryKeys.workspace(period), context.previous);
      }
      const message =
        err instanceof ApiError || err instanceof Error
          ? err.message
          : "Allocation failed";
      setErrorMsg(message);
    },
    onSuccess: () => {
      toast.success("Allocation recorded");
      onOpenChange(false);
    },
    onSettled: async () => {
      await queryClient.invalidateQueries({
        queryKey: queryKeys.workspace(period),
      });
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    mutation.mutate();
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="md">
        <DialogHeader
          title="Allocate funds"
          description={`Move or assign money in ${formatMonthLabel(period)}${
            cycleRange ? ` (${cycleRange})` : ""
          }`}
        />
        <form onSubmit={handleSubmit}>
          <DialogBody>
            <SegmentedControl<AllocationMode>
              value={mode}
              onChange={(next) => {
                setErrorMsg(null);
                setMode(next);
              }}
              options={[
                { value: "assign", label: "Assign" },
                { value: "move", label: "Move" },
                { value: "withdraw", label: "Withdraw" },
              ]}
            />

            <div className="budget-well flex items-center justify-between text-[12.5px]">
              <div className="flex flex-col gap-0.5">
                <span className="text-secondary">
                  {formatMonthLabel(period)}
                  {cycleRange ? ` (${cycleRange})` : ""} · Ready to Assign
                </span>
                {contextEnv && (
                  <span className="text-muted text-[11.5px]">
                    {contextEnv.name} available:{" "}
                    <strong className="amount text-[var(--text-primary)]">
                      {formatIDR(contextEnv.available)}
                    </strong>
                  </span>
                )}
              </div>
              <strong
                className={`amount text-[14px] ${
                  workspace.readyToAssign >= 0
                    ? "text-positive"
                    : "text-negative"
                }`}
              >
                {formatIDR(workspace.readyToAssign)}
              </strong>
            </div>

            {errorMsg && (
              <div className="rounded-[var(--r-sm)] border border-[var(--negative-border)] bg-[var(--negative-bg)] px-3 py-2 text-[12.5px] text-[var(--negative)]">
                {errorMsg}
              </div>
            )}

            {(mode === "move" || mode === "withdraw") && (
              <div className="space-y-1.5">
                <Label htmlFor="alloc-from">From envelope</Label>
                <Select
                  id="alloc-from"
                  value={fromId}
                  onChange={(e) => setFromId(e.target.value)}
                >
                  {activeEnvs.map((env) => (
                    <option key={env.id} value={env.id}>
                      {env.name} ({formatIDR(env.available)})
                    </option>
                  ))}
                </Select>
              </div>
            )}

            {(mode === "assign" || mode === "move") && (
              <div className="space-y-1.5">
                <Label htmlFor="alloc-to">To envelope</Label>
                <Select
                  id="alloc-to"
                  value={toId}
                  onChange={(e) => setToId(e.target.value)}
                >
                  {activeEnvs.map((env) => (
                    <option key={env.id} value={env.id}>
                      {env.name} ({formatIDR(env.available)})
                    </option>
                  ))}
                </Select>
              </div>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="alloc-amount">Amount</Label>
              <CurrencyInput
                id="alloc-amount"
                placeholder="e.g. 500.000 or 500k"
                value={amountRaw}
                onChange={(e) => setAmountRaw(e.target.value)}
                autoFocus
                required
              />
              {quickChips.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {quickChips.map((chip) => (
                    <button
                      key={chip.label}
                      type="button"
                      className="budget-chip"
                      onClick={() => setAmountRaw(String(chip.value))}
                    >
                      {chip.label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="alloc-memo">Memo (optional)</Label>
              <Input
                id="alloc-memo"
                placeholder="Note for this allocation"
                value={memo}
                onChange={(e) => setMemo(e.target.value)}
              />
            </div>
          </DialogBody>
          <DialogFooter>
            <Button
              type="button"
              variant="secondary"
              onClick={() => onOpenChange(false)}
              disabled={mutation.isPending}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={mutation.isPending}>
              {mutation.isPending
                ? "Saving..."
                : mode === "assign"
                  ? "Assign funds"
                  : mode === "move"
                    ? "Move money"
                    : "Withdraw to RTA"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
