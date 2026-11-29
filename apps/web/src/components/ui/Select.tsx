import * as React from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "../../lib/cn";

export interface SelectProps
  extends React.SelectHTMLAttributes<HTMLSelectElement> {}

export const Select = React.forwardRef<HTMLSelectElement, SelectProps>(
  ({ className, children, ...props }, ref) => (
    <div className="relative">
      <select
        ref={ref}
        className={cn(
          "w-full h-[var(--h-ctrl)] pl-3 pr-8 text-[13px] rounded-[var(--r-sm)] border border-[var(--border)] bg-[var(--bg-surface)] text-[var(--text-primary)] appearance-none transition-colors focus:outline-none focus:border-[var(--border-strong)] focus:ring-2 focus:ring-[var(--ring)] disabled:opacity-50",
          className,
        )}
        {...props}
      >
        {children}
      </select>
      <ChevronDown
        className="w-3.5 h-3.5 text-[var(--text-muted)] absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
        aria-hidden="true"
      />
    </div>
  ),
);
Select.displayName = "Select";
