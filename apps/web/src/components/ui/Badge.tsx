import * as React from "react";
import { cn } from "../../lib/cn";

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: "neutral" | "positive" | "negative" | "warning" | "info";
}

const badgeVariants: Record<NonNullable<BadgeProps["variant"]>, string> = {
  neutral:
    "bg-[var(--bg-well)] text-[var(--text-secondary)] border-[var(--border)]",
  positive:
    "bg-[var(--positive-bg)] text-[var(--positive)] border-[var(--positive-border)]",
  negative:
    "bg-[var(--negative-bg)] text-[var(--negative)] border-[var(--negative-border)]",
  warning:
    "bg-[var(--warning-bg)] text-[var(--warning)] border-[var(--warning-border)]",
  info: "bg-[var(--info-bg)] text-[var(--info)] border-[var(--info-border)]",
};

export function Badge({
  className,
  variant = "neutral",
  ...props
}: BadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium rounded-full border leading-tight",
        badgeVariants[variant],
        className,
      )}
      {...props}
    />
  );
}
