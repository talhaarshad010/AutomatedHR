import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex items-center gap-1 rounded-md px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide transition-colors focus:outline-none focus:ring-2 focus:ring-ring",
  {
    variants: {
      variant: {
        default: "bg-primary-fixed text-on-primary-fixed-variant",
        secondary: "bg-surface-container-high text-on-surface-variant",
        destructive: "bg-error-container text-on-error-container",
        outline: "ring-1 ring-outline-variant/50 text-on-surface-variant",
        success: "bg-success-light text-success",
        warning: "bg-warning-light text-warning",
        info: "bg-secondary-fixed text-on-secondary-fixed-variant",
        purple: "bg-secondary-fixed text-on-secondary-fixed-variant",
        ai: "bg-tertiary-fixed text-on-tertiary-fixed-variant",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof badgeVariants> {}

function Badge({ className, variant, ...props }: BadgeProps) {
  return (
    <div className={cn(badgeVariants({ variant }), className)} {...props} />
  );
}

export { Badge, badgeVariants };
