import type { ZbbInvariantAuditDto } from "@envel/contracts";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogHeader,
} from "../../components/ui/Dialog";
import { formatIDR, formatMonthLabel } from "../../lib/format";

export interface InvariantModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  period: string;
  invariant: ZbbInvariantAuditDto;
  activeEnvelopesSum: number;
}

export function InvariantModal({
  open,
  onOpenChange,
  period,
  invariant,
  activeEnvelopesSum,
}: InvariantModalProps) {
  const archivedBalance = invariant.totalEnvelopes - activeEnvelopesSum;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="sm">
        <DialogHeader
          title="Zero-Based Budget Audit"
          description="SUM(Account Balances) == RTA + SUM(Envelope Available)"
        />
        <DialogBody>
          <div className="budget-well flex flex-col gap-2.5 text-[13px]">
            <div className="flex items-center justify-between">
              <span className="text-secondary">Account cash</span>
              <strong className="amount">
                {formatIDR(invariant.totalCash)}
              </strong>
            </div>
            <div className="h-px bg-[var(--border)]" />
            <div className="flex items-center justify-between">
              <span className="text-secondary">Ready to Assign</span>
              <strong className="amount">
                {formatIDR(invariant.totalRta)}
              </strong>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-secondary">Envelopes available</span>
              <strong className="amount">
                {formatIDR(activeEnvelopesSum)}
              </strong>
            </div>
            {archivedBalance !== 0 && (
              <div className="flex items-center justify-between text-[12px] text-warning">
                <span>Held in archived envelopes</span>
                <span className="amount font-medium">
                  {formatIDR(archivedBalance)}
                </span>
              </div>
            )}
            <div className="h-px bg-[var(--border)]" />
            <div className="flex items-center justify-between">
              <span className="font-medium text-[var(--text-primary)]">
                Discrepancy
              </span>
              <Badge
                variant={invariant.isBalanced ? "positive" : "negative"}
                className="amount"
              >
                {formatIDR(invariant.discrepancy)} ·{" "}
                {invariant.isBalanced ? "Balanced" : "Unbalanced"}
              </Badge>
            </div>
          </div>
          <p className="text-[12px] text-muted">
            Calculated dynamically from ledger entries through{" "}
            {formatMonthLabel(period)}.
          </p>
        </DialogBody>
        <DialogFooter>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
