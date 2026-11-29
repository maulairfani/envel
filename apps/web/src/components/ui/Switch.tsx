import * as React from "react";
import * as RadixSwitch from "@radix-ui/react-switch";
import { cn } from "../../lib/cn";

export interface SwitchProps
  extends React.ComponentPropsWithoutRef<typeof RadixSwitch.Root> {}

export const Switch = React.forwardRef<
  React.ComponentRef<typeof RadixSwitch.Root>,
  SwitchProps
>(({ className, ...props }, ref) => (
  <RadixSwitch.Root
    ref={ref}
    className={cn(
      "peer inline-flex h-[18px] w-[32px] shrink-0 cursor-pointer items-center rounded-full border border-transparent bg-[var(--border-strong)] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] disabled:cursor-not-allowed disabled:opacity-50 data-[state=checked]:bg-[var(--accent)]",
      className,
    )}
    {...props}
  >
    <RadixSwitch.Thumb className="pointer-events-none block h-3.5 w-3.5 rounded-full bg-[var(--bg-surface)] shadow-sm transition-transform translate-x-0.5 data-[state=checked]:translate-x-[15px] data-[state=checked]:bg-[var(--accent-fg)]" />
  </RadixSwitch.Root>
));
Switch.displayName = "Switch";
