import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  MonthlyEnvelopeSummaryDto,
  WorkspaceSnapshotDto,
} from "@envel/contracts";
import {
  ArrowLeftRight,
  ChevronLeft,
  ChevronRight,
  Plus,
  RefreshCw,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "../../components/ui/Button";
import { Skeleton } from "../../components/ui/Skeleton";
import { apiFetch, ApiError } from "../../lib/api";
import {
  formatCycleRange,
  formatMonthLabel,
  shiftMonthPeriod,
} from "../../lib/format";
import { queryKeys } from "../../lib/query-keys";
import { AllocationModal, type AllocationMode } from "./AllocationModal";
import { Archive409Modal } from "./Archive409Modal";
import { BudgetTable } from "./BudgetTable";
import { EnvelopeModal } from "./EnvelopeModal";
import { InvariantModal } from "./InvariantModal";
import { SummaryStrip } from "./SummaryStrip";
import "./budget.css";

export interface BudgetPageProps {
  period: string;
  onPeriodChange: (nextPeriod: string) => void;
}

export function BudgetPage({ period, onPeriodChange }: BudgetPageProps) {
  const queryClient = useQueryClient();

  const workspaceQuery = useQuery({
    queryKey: queryKeys.workspace(period),
    queryFn: () =>
      apiFetch<WorkspaceSnapshotDto>(`/workspace?period=${period}`),
  });

  const [invariantOpen, setInvariantOpen] = React.useState(false);

  const [envelopeModalOpen, setEnvelopeModalOpen] = React.useState(false);
  const [editingEnvelope, setEditingEnvelope] =
    React.useState<MonthlyEnvelopeSummaryDto | null>(null);

  const [allocModalOpen, setAllocModalOpen] = React.useState(false);
  const [allocMode, setAllocMode] = React.useState<AllocationMode>("assign");
  const [allocEnvId, setAllocEnvId] = React.useState<string>("");
  const [allocAmount, setAllocAmount] = React.useState<string>("");

  const [archive409Env, setArchive409Env] =
    React.useState<MonthlyEnvelopeSummaryDto | null>(null);

  const archiveMutation = useMutation({
    mutationFn: async ({
      envelope,
      force,
    }: {
      envelope: MonthlyEnvelopeSummaryDto;
      force?: boolean;
    }) => {
      return apiFetch(`/envelopes/${envelope.id}/archive`, {
        method: "POST",
        body: JSON.stringify(
          force ? { archived: true, force: true } : { archived: true },
        ),
      });
    },
    onSuccess: async (_data, variables) => {
      toast.success(`"${variables.envelope.name}" archived`);
      setArchive409Env(null);
      await queryClient.invalidateQueries({
        queryKey: queryKeys.workspace(period),
      });
      await queryClient.invalidateQueries({ queryKey: queryKeys.envelopes });
    },
    onError: (err, variables) => {
      if (err instanceof ApiError && err.status === 409 && !variables.force) {
        setArchive409Env(variables.envelope);
        return;
      }
      toast.error(
        err instanceof Error ? err.message : "Failed to archive envelope",
      );
    },
  });

  const openAllocation = (
    envelopeId: string,
    mode: AllocationMode,
    amount = "",
  ) => {
    setAllocEnvId(envelopeId);
    setAllocMode(mode);
    setAllocAmount(amount);
    setAllocModalOpen(true);
  };

  const openCreateEnvelope = () => {
    setEditingEnvelope(null);
    setEnvelopeModalOpen(true);
  };

  const openEditEnvelope = (env: MonthlyEnvelopeSummaryDto) => {
    setEditingEnvelope(env);
    setEnvelopeModalOpen(true);
  };

  const ws = workspaceQuery.data;
  const activeEnvs = React.useMemo(
    () => (ws ? ws.envelopes.filter((e) => !e.isArchived) : []),
    [ws],
  );
  const activeEnvelopesSum = React.useMemo(
    () => activeEnvs.reduce((s, e) => s + e.available, 0),
    [activeEnvs],
  );
  const cycleRange =
    ws && ws.monthStartDay > 1
      ? formatCycleRange(ws.periodStart, ws.periodEnd)
      : undefined;

  return (
    <div>
      <div className="budget-topbar">
        <div className="budget-topbar-left">
          <h1 className="budget-page-title">Budget</h1>

          <div className="month-switcher">
            <button
              type="button"
              className="month-btn"
              onClick={() => onPeriodChange(shiftMonthPeriod(period, -1))}
              title="Previous month"
              aria-label="Previous month"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <div className="month-label-group">
              <div className="month-label">{formatMonthLabel(period)}</div>
              {cycleRange && (
                <div className="month-cycle-range">{cycleRange}</div>
              )}
            </div>
            <button
              type="button"
              className="month-btn"
              onClick={() => onPeriodChange(shiftMonthPeriod(period, 1))}
              title="Next month"
              aria-label="Next month"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          {ws && (
            <button
              type="button"
              className="status-trigger"
              onClick={() => setInvariantOpen(true)}
            >
              <span
                className={`status-dot ${
                  ws.invariant.isBalanced ? "positive" : "negative"
                }`}
              />
              <span>
                {ws.invariant.isBalanced ? "Balanced" : "Out of balance"}
              </span>
            </button>
          )}
        </div>

        <div className="budget-topbar-right">
          <Button
            variant="secondary"
            size="sm"
            disabled={!ws || activeEnvs.length === 0}
            onClick={() => openAllocation(activeEnvs[0]?.id ?? "", "move")}
          >
            <ArrowLeftRight className="w-3.5 h-3.5" />
            Move money
          </Button>
          <Button variant="secondary" size="sm" onClick={openCreateEnvelope}>
            <Plus className="w-3.5 h-3.5" />
            Envelope
          </Button>
        </div>
      </div>

      {workspaceQuery.isLoading && (
        <div className="space-y-5">
          <div className="summary-strip">
            <div className="summary-cell">
              <Skeleton className="h-3.5 w-28" />
              <Skeleton className="h-7 w-40 mt-1" />
              <Skeleton className="h-3.5 w-36 mt-1" />
            </div>
            <div className="summary-cell">
              <Skeleton className="h-3.5 w-28" />
              <Skeleton className="h-7 w-36 mt-1" />
              <Skeleton className="h-3.5 w-24 mt-1" />
            </div>
            <div className="summary-cell">
              <Skeleton className="h-3.5 w-28" />
              <Skeleton className="h-7 w-36 mt-1" />
              <Skeleton className="h-3.5 w-28 mt-1" />
            </div>
          </div>

          <div className="budget-wrap p-4 space-y-3">
            <Skeleton className="h-8 w-full" />
            <Skeleton className="h-11 w-full" />
            <Skeleton className="h-11 w-full" />
            <Skeleton className="h-11 w-full" />
          </div>
        </div>
      )}

      {workspaceQuery.isError && (
        <div className="budget-wrap p-8 text-center space-y-3">
          <p className="text-[14px] font-medium text-[var(--text-primary)]">
            Failed to load budget for {formatMonthLabel(period)}
          </p>
          <p className="text-[12.5px] text-muted">
            {workspaceQuery.error instanceof Error
              ? workspaceQuery.error.message
              : "An unexpected error occurred."}
          </p>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => workspaceQuery.refetch()}
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Retry
          </Button>
        </div>
      )}

      {ws && (
        <>
          <SummaryStrip
            period={period}
            cycleRange={cycleRange}
            readyToAssign={ws.readyToAssign}
            activeEnvelopes={activeEnvs}
            onAssignFunds={() =>
              openAllocation(activeEnvs[0]?.id ?? "", "assign")
            }
          />

          <BudgetTable
            groups={ws.envelopeGroups}
            envelopes={activeEnvs}
            onEditEnvelope={openEditEnvelope}
            onOpenAllocation={openAllocation}
            onArchiveEnvelope={(env) =>
              archiveMutation.mutate({ envelope: env })
            }
          />

          <AllocationModal
            open={allocModalOpen}
            onOpenChange={setAllocModalOpen}
            period={period}
            cycleRange={cycleRange}
            workspace={ws}
            initialMode={allocMode}
            initialEnvelopeId={allocEnvId}
            initialAmount={allocAmount}
          />

          <EnvelopeModal
            open={envelopeModalOpen}
            onOpenChange={setEnvelopeModalOpen}
            period={period}
            envelopeGroups={ws.envelopeGroups}
            envelope={editingEnvelope}
          />

          <InvariantModal
            open={invariantOpen}
            onOpenChange={setInvariantOpen}
            period={period}
            invariant={ws.invariant}
            activeEnvelopesSum={activeEnvelopesSum}
          />

          <Archive409Modal
            open={Boolean(archive409Env)}
            onOpenChange={(open) => {
              if (!open) setArchive409Env(null);
            }}
            period={period}
            envelope={archive409Env}
            isArchiving={archiveMutation.isPending}
            onMoveFirst={(env) => {
              setArchive409Env(null);
              const mode: AllocationMode =
                env.available > 0 ? "withdraw" : "move";
              openAllocation(env.id, mode, String(Math.abs(env.available)));
            }}
            onForceArchive={(env) =>
              archiveMutation.mutate({ envelope: env, force: true })
            }
          />
        </>
      )}
    </div>
  );
}
