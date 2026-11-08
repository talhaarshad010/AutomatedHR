"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { RankedTable } from "@/components/ats/ranked-table";

function CandidatesInner() {
  const params = useSearchParams();
  return <RankedTable pageSize={15} initialQuery={params.get("q") ?? ""} title="Candidates" />;
}

export default function CandidatesPage() {
  return (
    <Suspense>
      <CandidatesInner />
    </Suspense>
  );
}
