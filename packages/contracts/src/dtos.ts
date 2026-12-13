import type {
  AccountType,
  AdjustmentDirection,
  CategoryKind,
  GoalStatus,
  Recurrence,
  ScheduledOccurrenceStatus,
  ScheduledPaymentType,
  TargetType,
  TransactionType,
} from "./schemas.js";

export interface ApiDataResponse<T> {
  data: T;
}

export interface ApiErrorPayload {
  error: {
    code: string;
    message: string;
    details?: Record<string, unknown>;
  };
}

export interface AccountDto {
  id: string;
  userId: string;
  name: string;
  type: AccountType;
  isArchived: boolean;
  createdAt: Date | string;
}

export interface AccountBalanceDto {
  id: string;
  name: string;
  type: AccountType;
  isArchived: boolean;
  balance: number;
}

export interface CategoryDto {
  id: string;
  userId: string;
  name: string;
  kind: CategoryKind;
  parentId: string | null;
  icon: string | null;
  color: string | null;
  sortOrder: number;
  isArchived: boolean;
  createdAt: Date | string;
}

export interface EnvelopeGroupDto {
  id: string;
  userId: string;
  name: string;
  sortOrder: number;
  isArchived: boolean;
  createdAt: Date | string;
}

export interface EnvelopeDto {
  id: string;
  userId: string;
  groupId: string | null;
  name: string;
  notes: string | null;
  icon: string | null;
  color: string | null;
  targetType: TargetType | null;
  targetAmount: number | null;
  targetDate: string | null;
  sortOrder: number;
  isArchived: boolean;
  createdAt: Date | string;
}

export interface MonthlyEnvelopeSummaryDto {
  id: string;
  groupId: string | null;
  name: string;
  notes: string | null;
  icon: string | null;
  color: string | null;
  targetType: string | null;
  targetAmount: number | null;
  targetDate: string | null;
  isArchived: boolean;
  rollover: number;
  assigned: number;
  spent: number;
  available: number;
}

export interface ZbbInvariantAuditDto {
  totalCash: number;
  totalRta: number;
  totalEnvelopes: number;
  discrepancy: number;
  isBalanced: boolean;
}

export interface UserSettingsDto {
  monthStartDay: number;
}

export interface WorkspaceSnapshotDto {
  period: string;
  monthStartDay: number;
  periodStart: string;
  periodEnd: string;
  readyToAssign: number;
  accounts: AccountBalanceDto[];
  envelopeGroups: EnvelopeGroupDto[];
  envelopes: MonthlyEnvelopeSummaryDto[];
  goals: WorkspaceGoalDto[];
  invariant: ZbbInvariantAuditDto;
}

export interface TransactionDto {
  id: string;
  userId: string;
  accountId: string;
  transferAccountId: string | null;
  categoryId: string | null;
  envelopeId: string | null;
  type: TransactionType;
  adjustmentDirection: AdjustmentDirection | null;
  amount: number;
  occurredDate: string;
  payee: string | null;
  memo: string | null;
  createdAt: Date | string;
  updatedAt: Date | string;
}

export interface AdjustAccountBalanceResultDto {
  accountId: string;
  previousBalance: number;
  targetBalance: number;
  delta: number;
  adjusted: boolean;
  transaction: TransactionDto | null;
}

export interface TransactionListDto {
  items: TransactionDto[];
  total: number;
}

export interface AllocationDto {
  id: string;
  userId: string;
  period: string;
  fromEnvelopeId: string | null;
  toEnvelopeId: string | null;
  amount: number;
  memo: string | null;
  createdAt: Date | string;
}

export interface ScheduledPaymentDto {
  id: string;
  userId: string;
  name: string;
  payee: string | null;
  type: ScheduledPaymentType;
  amount: number;
  accountId: string;
  categoryId: string | null;
  envelopeId: string | null;
  transferAccountId: string | null;
  recurrence: Recurrence;
  intervalCount: number;
  anchorDay: number;
  anchorMonth: number | null;
  nextDueDate: string;
  isActive: boolean;
  createdAt: Date | string;
  updatedAt: Date | string;
}

export interface ScheduledPaymentOccurrenceDto {
  id: string;
  userId: string;
  scheduledPaymentId: string;
  dueDate: string;
  status: ScheduledOccurrenceStatus;
  transactionId: string | null;
  postedAt: Date | string | null;
  createdAt: Date | string;
}

export interface UpcomingScheduledPaymentDto {
  scheduledPaymentId: string;
  dueDate: string;
  isOverdue: boolean;
  scheduledPayment: ScheduledPaymentDto;
}

export interface PostScheduledPaymentResultDto {
  created: boolean;
  occurrence: ScheduledPaymentOccurrenceDto;
  transaction: TransactionDto;
  warning?: "envelope_underfunded";
  available?: number;
}

export interface SkipScheduledOccurrenceResultDto {
  created: boolean;
  occurrence: ScheduledPaymentOccurrenceDto;
}

export interface GoalDto {
  id: string;
  userId: string;
  name: string;
  notes: string | null;
  targetAmount: number;
  targetDate: string | null;
  status: GoalStatus;
  sortOrder: number;
  convertedEnvelopeId: string | null;
  convertedAt: Date | string | null;
  createdAt: Date | string;
  updatedAt: Date | string;
}

export interface GoalProgressDto {
  goalId: string;
  convertedEnvelopeId: string | null;
  targetAmount: number;
  available: number | null;
  progressRatio: number | null;
  isFunded: boolean;
}

export interface GoalConversionDto {
  created: boolean;
  goal: GoalDto;
  envelope: EnvelopeDto;
}

export interface WorkspaceGoalDto extends GoalDto {
  available: number | null;
  progressRatio: number | null;
  isFunded: boolean;
}
