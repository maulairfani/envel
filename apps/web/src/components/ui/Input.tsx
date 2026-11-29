import * as React from "react";
import { cn } from "../../lib/cn";

export interface LabelProps
  extends React.LabelHTMLAttributes<HTMLLabelElement> {}

export const Label = React.forwardRef<HTMLLabelElement, LabelProps>(
  ({ className, ...props }, ref) => (
    <label
      ref={ref}
      className={cn(
        "block text-[12px] font-medium text-[var(--text-secondary)] mb-1.5",
        className,
      )}
      {...props}
    />
  ),
);
Label.displayName = "Label";

export interface InputProps
  extends React.InputHTMLAttributes<HTMLInputElement> {}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, type = "text", ...props }, ref) => (
    <input
      ref={ref}
      type={type}
      className={cn(
        "w-full h-[var(--h-ctrl)] px-3 text-[13px] rounded-[var(--r-sm)] border border-[var(--border)] bg-[var(--bg-surface)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] transition-colors focus:outline-none focus:border-[var(--border-strong)] focus:ring-2 focus:ring-[var(--ring)] disabled:opacity-50",
        className,
      )}
      {...props}
    />
  ),
);
Input.displayName = "Input";

export interface CurrencyInputProps extends Omit<InputProps, "type"> {}

export const CurrencyInput = React.forwardRef<
  HTMLInputElement,
  CurrencyInputProps
>(({ className, placeholder = "50000 or 50k", ...props }, ref) => (
  <div className="relative flex items-center">
    <span className="absolute left-3 text-[12px] font-medium text-[var(--text-muted)] select-none pointer-events-none">
      Rp
    </span>
    <Input
      ref={ref}
      type="text"
      inputMode="decimal"
      placeholder={placeholder}
      className={cn("pl-9 mono amount", className)}
      {...props}
    />
  </div>
));
CurrencyInput.displayName = "CurrencyInput";
