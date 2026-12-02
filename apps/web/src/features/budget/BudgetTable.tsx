import * as React from "react";
import type {
  EnvelopeGroupDto,
  MonthlyEnvelopeSummaryDto,
} from "@envel/contracts";
import {
  Archive,
  ArrowLeftRight,
  ChevronDown,
  ChevronRight,
} from "lucide-react";
import { Badge } from "../../components/ui/Badge";
import { formatIDR } from "../../lib/format";
import type { AllocationMode } from "./AllocationModal";

const COLLAPSED_STORAGE_KEY = "envel:budget:collapsed-groups";

function loadCollapsedGroups(): Record<string, boolean> {
  try {
    const raw = localStorage.getItem(COLLAPSED_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Record<string, boolean>) : {};
  } catch {
    return {};
  }
}

export interface BudgetTableProps {
  groups: EnvelopeGroupDto[];
  envelopes: MonthlyEnvelopeSummaryDto[];
  onEditEnvelope: (envelope: MonthlyEnvelopeSummaryDto) => void;
  onOpenAllocation: (
    envelopeId: string,
    mode: AllocationMode,
    amount?: string,
  ) => void;
  onArchiveEnvelope: (envelope: MonthlyEnvelopeSummaryDto) => void;
}

export function BudgetTable({
  groups,
  envelopes,
  onEditEnvelope,
  onOpenAllocation,
  onArchiveEnvelope,
}: BudgetTableProps) {
  const [collapsed, setCollapsed] =
    React.useState<Record<string, boolean>>(loadCollapsedGroups);

  const toggleGroup = (groupKey: string) => {
    setCollapsed((prev) => {
      const next = { ...prev, [groupKey]: !prev[groupKey] };
      try {
        localStorage.setItem(COLLAPSED_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  const activeGroups = groups.filter((g) => !g.isArchived);
  const ungroupedEnvelopes = envelopes.filter((e) => e.groupId === null);

  const sections: {
    key: string;
    name: string;
    items: MonthlyEnvelopeSummaryDto[];
  }[] = activeGroups.map((g) => ({
    key: g.id,
    name: g.name,
    items: envelopes.filter((e) => e.groupId === g.id),
  }));

  if (ungroupedEnvelopes.length > 0) {
    sections.push({
      key: "__ungrouped__",
      name: "Ungrouped",
      items: ungroupedEnvelopes,
    });
  }

  return (
    <div className="budget-wrap">
      <div className="budget-grid budget-head">
        <div>Envelope</div>
        <div className="num-col">Rollover</div>
        <div className="num-col">Assigned</div>
        <div className="num-col">Spent</div>
        <div className="num-col">Available</div>
        <div />
      </div>

      {sections.map((section) => {
        const isCollapsed = Boolean(collapsed[section.key]);
        const gRoll = section.items.reduce((s, e) => s + e.rollover, 0);
        const gAss = section.items.reduce((s, e) => s + e.assigned, 0);
        const gSp = section.items.reduce((s, e) => s + e.spent, 0);
        const gAv = section.items.reduce((s, e) => s + e.available, 0);

        return (
          <React.Fragment key={section.key}>
            <div
              className="budget-grid group-row"
              onClick={() => toggleGroup(section.key)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  toggleGroup(section.key);
                }
              }}
              aria-expanded={!isCollapsed}
            >
              <div className="group-title">
                {isCollapsed ? (
                  <ChevronRight className="w-3.5 h-3.5 text-muted" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5 text-muted" />
                )}
                <span>{section.name}</span>
                <span className="text-muted font-normal">
                  {section.items.length}
                </span>
              </div>
              <div className="num-col amount">{formatIDR(gRoll)}</div>
              <div className="num-col amount">{formatIDR(gAss)}</div>
              <div className="num-col amount">{formatIDR(gSp)}</div>
              <div className="num-col amount text-secondary font-medium">
                {formatIDR(gAv)}
              </div>
              <div />
            </div>

            {!isCollapsed &&
              section.items.map((env) => {
                const isOver = env.available < 0;
                const availCls = isOver
                  ? "avail-neg"
                  : env.available > 0
                    ? "avail-pos"
                    : "avail-zero";

                let targetNode: React.ReactNode = null;
                if (env.targetType && env.targetAmount) {
                  const base =
                    env.targetType === "spend_monthly"
                      ? env.rollover + env.assigned
                      : env.available;
                  const pct = Math.max(
                    0,
                    Math.min(100, Math.round((base / env.targetAmount) * 100)),
                  );
                  const fillCls = isOver ? "neg" : pct < 100 ? "warn" : "";
                  const labelMap: Record<string, string> = {
                    spend_monthly: "Monthly",
                    save_monthly: "Save / mo",
                    save_total: "Goal",
                    save_by_date: `By ${env.targetDate?.slice(0, 7) ?? ""}`,
                  };
                  targetNode = (
                    <div className="env-target-line">
                      <div className="progress-track">
                        <div
                          className={`progress-fill ${fillCls}`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <span>
                        {labelMap[env.targetType] ?? "Target"}{" "}
                        <span className="amount">
                          {formatIDR(env.targetAmount)}
                        </span>
                      </span>
                    </div>
                  );
                }

                return (
                  <div key={env.id} className="budget-grid env-row">
                    <div className="env-name-col">
                      <div className="env-title-line">
                        <span
                          className="env-dot"
                          style={{ background: env.color ?? "#141416" }}
                        />
                        <button
                          type="button"
                          className="env-name-btn"
                          onClick={() => onEditEnvelope(env)}
                          title="Edit envelope"
                        >
                          {env.name}
                        </button>
                        {isOver && <Badge variant="negative">Overspent</Badge>}
                      </div>
                      {targetNode}
                    </div>

                    <div
                      className={`num-col amount ${
                        env.rollover < 0 ? "text-negative" : "text-secondary"
                      }`}
                    >
                      {formatIDR(env.rollover)}
                    </div>

                    <div className="num-col">
                      <button
                        type="button"
                        className="cell-interactive amount"
                        onClick={() => onOpenAllocation(env.id, "assign")}
                        title="Assign or adjust"
                      >
                        {formatIDR(env.assigned)}
                      </button>
                    </div>

                    <div
                      className={`num-col amount ${
                        env.spent > 0 ? "text-secondary" : "text-muted"
                      }`}
                    >
                      {env.spent > 0 ? `-${formatIDR(env.spent)}` : "Rp 0"}
                    </div>

                    <div className="num-col">
                      <button
                        type="button"
                        className={`avail-value ${availCls} amount`}
                        onClick={() =>
                          onOpenAllocation(env.id, isOver ? "move" : "assign")
                        }
                        title={
                          isOver ? "Cover overspending" : "Move or assign funds"
                        }
                      >
                        {formatIDR(env.available)}
                      </button>
                    </div>

                    <div className="row-actions">
                      <button
                        type="button"
                        className="row-action-btn"
                        onClick={() => onOpenAllocation(env.id, "move")}
                        title="Move money"
                        aria-label={`Move money for ${env.name}`}
                      >
                        <ArrowLeftRight className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        className="row-action-btn"
                        onClick={() => onArchiveEnvelope(env)}
                        title="Archive envelope"
                        aria-label={`Archive ${env.name}`}
                      >
                        <Archive className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
          </React.Fragment>
        );
      })}
    </div>
  );
}
