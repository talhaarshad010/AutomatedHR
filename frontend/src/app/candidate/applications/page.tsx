"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { ApplicationCard } from "@/components/ats/application-card";
import { PageHeader } from "@/components/ui/page-header";
import { myApplications, type MyApplication } from "@/lib/api/ats";

export default function MyApplicationsPage() {
  const [apps, setApps] = useState<MyApplication[] | null>(null);
  useEffect(() => {
    myApplications().then(setApps).catch((e) => { toast.error(e.message); setApps([]); });
  }, []);
  return (
    <div className="space-y-8">
      <PageHeader title="My Applications" description="Every role you've applied for and where it stands." />
      {!apps ? <div className="skeleton h-48 w-full" /> : apps.length ? (
        <div className="grid gap-6 lg:grid-cols-2">{apps.map((a) => <ApplicationCard key={a.id} app={a} />)}</div>
      ) : <p className="text-on-surface-variant">You haven&apos;t applied to any roles yet.</p>}
    </div>
  );
}
