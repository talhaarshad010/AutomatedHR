import { PageHeader } from "@/components/ui/page-header";
import { EmptyState } from "@/components/ui/empty-state";
import { Star } from "lucide-react";

export default function PerformancePage() {
  return (
    <div className="space-y-6 animate-fade-in">
      <PageHeader
        title="Performance Management"
        description="Create and track employee performance reviews"
        icon={Star}
      />

      <EmptyState
        icon={<Star className="h-8 w-8 text-muted-foreground" />}
        title="No performance reviews"
        description="Performance reviews will be available once performance management is fully implemented."
      />
    </div>
  );
}
