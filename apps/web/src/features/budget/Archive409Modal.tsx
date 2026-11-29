import type { MonthlyEnvelopeSummaryDto } from "@envel/contracts";
import { Button } from "../../components/ui/Button";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogHeader,
} from "../../components/ui/Dialog";
import { formatIDR, formatMonthLabel } from "../../lib/format";

export interface Archive409ModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  period: string;
  envelope: MonthlyEnvelopeSummaryDto | null;
  isArchiving: boolean;
  onMoveFirst: (envelope: MonthlyEnvelopeSummaryDto) => void;
  onForceArchive: (envelope: MonthlyEnvelopeSummaryDto) => void;
}

export function Archive409Modal({
  open,
  onOpenChange,
  period,
  envelope,
  isArchiving,
  onMoveFirst,
  onForceArchive,
}: Archive409ModalProps) {
  if (!envelope) return null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="sm">
        <DialogHeader
          title="Envelope has remaining balance"
          description="Confirm how to handle funds before archiving"
        />
        <DialogBody>
          <div
            className="budget-well text-[13px]"
            style={{
              borderColor: "var(--warning-border)",
              background: "var(--warning-bg)",
              color: "var(--warning)",
            }}
          >
            <strong>{envelope.name}</strong> currently holds{" "}
            <strong className="amount">{formatIDR(envelope.available)}</strong>{" "}
            in {formatMonthLabel(period)}.
          </div>
          <p className="text-[13px] text-secondary leading-relaxed">
            Move the remaining balance back to Ready to Assign or another
            envelope before archiving, or force archive to keep the balance
            tucked away in archived envelopes.
          </p>
        </DialogBody>
        <DialogFooter>
          <Button
            variant="secondary"
            onClick={() => onMoveFirst(envelope)}
            disabled={isArchiving}
          >
            Move balance first
          </Button>
          <Button
            variant="danger"
            onClick={() => onForceArchive(envelope)}
            disabled={isArchiving}
          >
            {isArchiving ? "Archiving..." : "Force archive"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
