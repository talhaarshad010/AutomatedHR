import { cn } from "@/lib/utils";

function Skeleton({
  className,
  ...props
}: React.HTMLAttributes<HTMLSpanElement>) {
  return (
    <span
      className={cn("skeleton block h-4 w-full", className)}
      {...props}
    />
  );
}

export { Skeleton };
