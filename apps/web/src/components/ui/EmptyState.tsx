import * as React from "react";
import { cn } from "../../lib/cn";

export interface EmptyStateProps {
  icon?: React.ReactNode;
  title: string;
  description?: string;
  action?: React.ReactNode;
  className?: string;
}

export function EmptyState({
  icon,
  title,
  description,
  action,
  className,
}: EmptyStateProps) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center text-center py-12 px-6 rounded-[var(--r-lg)] border border-dashed border-[var(--border)] bg-[var(--bg-surface)]",
        className,
      )}
    >
      {icon && (
        <div className="w-10 h-10 rounded-[var(--r-md)] bg-[var(--bg-well)] text-[var(--text-muted)] flex items-center justify-center mb-3">
          {icon}
        </div>
      )}
      <h3 className="text-[14px] font-semibold text-[var(--text-primary)]">
        {title}
      </h3>
      {description && (
        <p className="text-[12.5px] text-[var(--text-muted)] mt-1 max-w-[340px]">
          {description}
        </p>
      )}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
