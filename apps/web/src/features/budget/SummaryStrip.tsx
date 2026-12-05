import type { MonthlyEnvelopeSummaryDto } from "@envel/contracts";
import { Badge } from "../../components/ui/Badge";
import { formatIDR, formatMonthLabel } from "../../lib/format";

export interface SummaryStripProps {
  period: string;
  cycleRange?: string;
  readyToAssign: number;
  activeEnvelopes: MonthlyEnvelopeSummaryDto[];
  onAssignFunds: () => void;
}

export function SummaryStrip({
  period,
  cycleRange,
  readyToAssign,
  activeEnvelopes,
  onAssignFunds,
}: SummaryStripProps) {
  const totalAssigned = activeEnvelopes.reduce((s, e) => s + e.assigned, 0);
  const totalSpent = activeEnvelopes.reduce((s, e) => s + e.spent, 0);
  const totalAvailable = activeEnvelopes.reduce((s, e) => s + e.available, 0);
  const overspentCount = activeEnvelopes.filter((e) => e.available < 0).length;

  const rtaClass =
    readyToAssign > 0
      ? "text-positive"
      : readyToAssign < 0
        ? "text-negative"
        : "";

  return (
    <div className="summary-strip">
      <div className="summary-cell">
        <div className="summary-label">
          <span>Ready to Assign</span>
          {readyToAssign < 0 && <Badge variant="negative">Over-assigned</Badge>}
        </div>
        <div className={`summary-value amount ${rtaClass}`}>
          {formatIDR(readyToAssign)}
        </div>
        <div className="summary-foot">
          <span>
            {readyToAssign > 0
              ? "Unallocated cash available"
              : readyToAssign === 0
                ? "All cash assigned"
                : "Withdraw from an envelope to balance"}
          </span>
          {readyToAssign > 0 && (
            <button
              type="button"
              className="inline-link"
              onClick={onAssignFunds}
            >
              Assign funds
            </button>
          )}
        </div>
      </div>

      <div className="summary-cell">
        <div className="summary-label">
          <span>Assigned in {formatMonthLabel(period)}</span>
          {cycleRange && (
            <span className="summary-cycle-range">{cycleRange}</span>
          )}
        </div>
        <div className="summary-value amount">{formatIDR(totalAssigned)}</div>
        <div className="summary-foot">
          <span>
            Spent{" "}
            <strong className="amount font-medium">
              {formatIDR(totalSpent)}
            </strong>
          </span>
        </div>
      </div>

      <div className="summary-cell">
        <div className="summary-label">
          <span>Total Available</span>
          {overspentCount > 0 && (
            <Badge variant="negative">{overspentCount} overspent</Badge>
          )}
        </div>
        <div className="summary-value amount">{formatIDR(totalAvailable)}</div>
        <div className="summary-foot">
          <span>Includes prior rollover</span>
        </div>
      </div>
    </div>
  );
}
