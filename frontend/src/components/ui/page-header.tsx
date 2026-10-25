import { cn } from "@/lib/utils";
import { LucideIcon } from "lucide-react";

interface PageHeaderProps {
  title: string;
  description?: string;
  icon?: LucideIcon;
  children?: React.ReactNode;
}

export function PageHeader({
  title,
  description,
  icon: Icon,
  children,
}: PageHeaderProps) {
  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="space-y-1">
        <div className="flex items-center gap-3">
          {Icon && (
            <div className="flex items-center justify-center h-10 w-10 rounded-lg bg-cta-gradient text-white shadow-sm">
              <Icon className="h-5 w-5" />
            </div>
          )}
          <h1 className="font-headline text-2xl font-extrabold tracking-tight text-primary">
            {title}
          </h1>
        </div>
        {description && (
          <p className={cn("text-sm text-on-surface-variant", Icon && "ml-[52px]")}>
            {description}
          </p>
        )}
      </div>
      {children && <div className="flex items-center gap-2">{children}</div>}
    </div>
  );
}
