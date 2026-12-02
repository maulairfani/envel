import * as React from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  createEnvelopeSchema,
  updateEnvelopeSchema,
  type EnvelopeGroupDto,
  type MonthlyEnvelopeSummaryDto,
  type TargetType,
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
import { Select } from "../../components/ui/Select";
import { apiFetch, ApiError } from "../../lib/api";
import { parseAmountInput } from "../../lib/format";
import { queryKeys } from "../../lib/query-keys";

const ENVELOPE_COLORS = [
  "#0d7a5f",
  "#2563eb",
  "#7c3aed",
  "#d97706",
  "#db2777",
  "#0891b2",
  "#4b5563",
  "#141416",
];

export interface EnvelopeModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  period: string;
  envelopeGroups: EnvelopeGroupDto[];
  envelope?: MonthlyEnvelopeSummaryDto | null;
}

export function EnvelopeModal({
  open,
  onOpenChange,
  period,
  envelopeGroups,
  envelope,
}: EnvelopeModalProps) {
  const isEdit = Boolean(envelope);
  const queryClient = useQueryClient();
  const activeGroups = envelopeGroups.filter((g) => !g.isArchived);

  const [name, setName] = React.useState("");
  const [groupId, setGroupId] = React.useState<string>("");
  const [color, setColor] = React.useState<string>(
    ENVELOPE_COLORS[0] ?? "#0d7a5f",
  );
  const [targetType, setTargetType] = React.useState<TargetType | "">("");
  const [targetAmountRaw, setTargetAmountRaw] = React.useState("");
  const [targetDate, setTargetDate] = React.useState("");
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!open) return;
    setErrorMsg(null);
    if (envelope) {
      setName(envelope.name);
      setGroupId(envelope.groupId ?? "");
      setColor(envelope.color ?? ENVELOPE_COLORS[0] ?? "#0d7a5f");
      setTargetType((envelope.targetType as TargetType | null) ?? "");
      setTargetAmountRaw(
        envelope.targetAmount ? String(envelope.targetAmount) : "",
      );
      setTargetDate(
        envelope.targetDate ? envelope.targetDate.slice(0, 10) : "",
      );
    } else {
      setName("");
      setGroupId(activeGroups[0]?.id ?? "");
      setColor(ENVELOPE_COLORS[0] ?? "#0d7a5f");
      setTargetType("");
      setTargetAmountRaw("");
      setTargetDate("");
    }
  }, [open, envelope]);

  const mutation = useMutation({
    mutationFn: async () => {
      const hasTarget = targetType !== "";
      const parsedAmount = hasTarget ? parseAmountInput(targetAmountRaw) : null;

      if (hasTarget && (!parsedAmount || parsedAmount <= 0)) {
        throw new Error("Target amount must be a positive number");
      }
      if (targetType === "save_by_date" && !targetDate) {
        throw new Error("Target date is required for Save by Date targets");
      }

      const payload = {
        name: name.trim(),
        groupId: groupId || null,
        color,
        targetType: hasTarget ? targetType : null,
        targetAmount: hasTarget ? parsedAmount : null,
        targetDate: targetType === "save_by_date" ? targetDate : null,
      };

      if (isEdit && envelope) {
        const validated = updateEnvelopeSchema.safeParse(payload);
        if (!validated.success) {
          throw new Error(
            validated.error.issues[0]?.message ?? "Invalid envelope details",
          );
        }
        return apiFetch(`/envelopes/${envelope.id}`, {
          method: "PATCH",
          body: JSON.stringify(validated.data),
        });
      }

      const validated = createEnvelopeSchema.safeParse(payload);
      if (!validated.success) {
        throw new Error(
          validated.error.issues[0]?.message ?? "Invalid envelope details",
        );
      }
      return apiFetch("/envelopes", {
        method: "POST",
        body: JSON.stringify(validated.data),
      });
    },
    onSuccess: async () => {
      toast.success(
        isEdit
          ? `Envelope "${name.trim()}" updated`
          : `Envelope "${name.trim()}" created`,
      );
      await queryClient.invalidateQueries({
        queryKey: queryKeys.workspace(period),
      });
      await queryClient.invalidateQueries({ queryKey: queryKeys.envelopes });
      onOpenChange(false);
    },
    onError: (err) => {
      const message =
        err instanceof ApiError || err instanceof Error
          ? err.message
          : "Failed to save envelope";
      setErrorMsg(message);
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    mutation.mutate();
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="sm">
        <DialogHeader
          title={isEdit ? "Edit envelope" : "New envelope"}
          description={
            isEdit
              ? "Update envelope details or monthly target"
              : "Create a budget envelope to allocate funds"
          }
        />
        <form onSubmit={handleSubmit}>
          <DialogBody>
            {errorMsg && (
              <div className="rounded-[var(--r-sm)] border border-[var(--negative-border)] bg-[var(--negative-bg)] px-3 py-2 text-[12.5px] text-[var(--negative)]">
                {errorMsg}
              </div>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="env-name">Name</Label>
              <Input
                id="env-name"
                placeholder="e.g. Groceries, Rent, Emergency Fund"
                value={name}
                onChange={(e) => setName(e.target.value)}
                autoFocus
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="env-group">Group</Label>
              <Select
                id="env-group"
                value={groupId}
                onChange={(e) => setGroupId(e.target.value)}
              >
                <option value="">Ungrouped</option>
                {activeGroups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label>Color</Label>
              <div className="flex items-center gap-2 flex-wrap">
                {ENVELOPE_COLORS.map((swatch) => {
                  const selected = color === swatch;
                  return (
                    <button
                      key={swatch}
                      type="button"
                      onClick={() => setColor(swatch)}
                      aria-label={`Select color ${swatch}`}
                      className="w-6 h-6 rounded-full cursor-pointer transition-transform"
                      style={{
                        backgroundColor: swatch,
                        outline: selected
                          ? "2px solid var(--text-primary)"
                          : "none",
                        outlineOffset: "2px",
                        transform: selected ? "scale(1.08)" : "scale(1)",
                      }}
                    />
                  );
                })}
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="env-target-type">Target type</Label>
              <Select
                id="env-target-type"
                value={targetType}
                onChange={(e) =>
                  setTargetType(e.target.value as TargetType | "")
                }
              >
                <option value="">No target</option>
                <option value="spend_monthly">Monthly spending</option>
                <option value="save_monthly">Save monthly</option>
                <option value="save_total">Savings goal (total)</option>
                <option value="save_by_date">Save by date</option>
              </Select>
            </div>

            {targetType !== "" && (
              <div className="space-y-1.5">
                <Label htmlFor="env-target-amount">Target amount</Label>
                <CurrencyInput
                  id="env-target-amount"
                  placeholder="e.g. 1.500.000 or 1.5m"
                  value={targetAmountRaw}
                  onChange={(e) => setTargetAmountRaw(e.target.value)}
                />
              </div>
            )}

            {targetType === "save_by_date" && (
              <div className="space-y-1.5">
                <Label htmlFor="env-target-date">Target date</Label>
                <Input
                  id="env-target-date"
                  type="date"
                  value={targetDate}
                  onChange={(e) => setTargetDate(e.target.value)}
                  required
                />
              </div>
            )}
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
                : isEdit
                  ? "Save changes"
                  : "Create envelope"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
