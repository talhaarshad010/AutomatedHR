"use client";

import React, { useEffect, useState, useCallback } from "react";
import dynamic from "next/dynamic";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft, UserCircle2, ShieldCheck, Calendar, FileText } from "lucide-react";

import { PageHeader } from "@/components/ui/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusBadge } from "@/components/ui/status-badge";

import { fetchEmployeeProfile, type EmployeeProfile } from "@/lib/api/endpoints";

// Eager load Overview and Documents
import { OverviewTab } from "./_components/overview-tab";
import { DocumentsTab } from "./_components/documents-tab";

// Lazy load Attendance and Probation tabs for performance
const AttendanceTab = dynamic(
  () => import("./_components/attendance-tab").then((mod) => mod.AttendanceTab),
  { loading: () => <TabSkeleton /> }
);
const ProbationTab = dynamic(
  () => import("./_components/probation-tab").then((mod) => mod.ProbationTab),
  { loading: () => <TabSkeleton /> }
);

function TabSkeleton() {
  return (
    <div className="space-y-4">
      <Skeleton className="h-[200px] w-full rounded-xl" />
      <Skeleton className="h-[300px] w-full rounded-xl" />
    </div>
  );
}

export default function EmployeeProfilePage() {
  const params = useParams();
  const router = useRouter();
  const employeeId = params.id as string;

  const [profile, setProfile] = useState<EmployeeProfile | null>(null);
  const [loading, setLoading] = useState(true);

  const loadProfile = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchEmployeeProfile(employeeId);
      setProfile(data);
    } catch {
      // API error handled gracefully
    } finally {
      setLoading(false);
    }
  }, [employeeId]);

  useEffect(() => {
    loadProfile();
  }, [loadProfile]);

  if (loading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-10 w-32 mb-6" />
        <Card className="border-0 shadow-sm mb-6">
          <CardContent className="p-6 flex gap-6 items-center">
            <Skeleton className="h-24 w-24 rounded-full" />
            <div className="space-y-3 flex-1">
              <Skeleton className="h-8 w-1/3" />
              <Skeleton className="h-4 w-1/4" />
              <Skeleton className="h-4 w-1/5" />
            </div>
          </CardContent>
        </Card>
        <TabSkeleton />
      </div>
    );
  }

  if (!profile) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[50vh] text-center">
        <div className="h-16 w-16 bg-muted rounded-full flex items-center justify-center mb-4">
          <UserCircle2 className="h-8 w-8 text-muted-foreground" />
        </div>
        <h2 className="text-xl font-semibold mb-2">Employee Not Found</h2>
        <p className="text-muted-foreground mb-6">The profile you&apos;re looking for does not exist or you don&apos;t have access.</p>
        <Button onClick={() => router.push("/post-hiring/employees")}>
          <ArrowLeft className="h-4 w-4 mr-2" /> Back to Directory
        </Button>
      </div>
    );
  }

  const { employee, candidate } = profile;
  const initials = `${candidate.first_name[0]}${candidate.last_name[0]}`.toUpperCase();

  return (
    <div className="space-y-6 animate-fade-in max-w-6xl mx-auto pb-10">
      <Button 
        variant="ghost" 
        onClick={() => router.push("/post-hiring/employees")}
        className="mb-2 -ml-4 text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="h-4 w-4 mr-2" /> Back to Directory
      </Button>

      {/* ── Profile Header Card ────────────────────────────────────── */}
      <Card className="border-0 shadow-sm bg-gradient-to-r from-card to-primary/5">
        <CardContent className="p-6 sm:p-8">
          <div className="flex flex-col sm:flex-row gap-6 items-start sm:items-center">
            <Avatar className="h-24 w-24 border-4 border-white shadow-md">
              <AvatarImage src={`https://api.dicebear.com/7.x/initials/svg?seed=${candidate.first_name} ${candidate.last_name}`} />
              <AvatarFallback className="bg-primary/10 text-primary text-2xl font-bold">
                {initials}
              </AvatarFallback>
            </Avatar>
            
            <div className="flex-1 space-y-1">
              <h1 className="text-3xl font-bold tracking-tight">
                {candidate.first_name} {candidate.last_name}
              </h1>
              <p className="text-lg text-muted-foreground font-medium">
                {employee.designation} <span className="text-muted-foreground/50 mx-2">•</span> {employee.department}
              </p>
              <div className="flex flex-wrap items-center gap-3 pt-2">
                <StatusBadge status={employee.status} />
                <Badge variant="outline" className="bg-background/50">
                  {employee.employment_type}
                </Badge>
                <span className="text-sm text-muted-foreground font-mono ml-auto">
                  ID: {employee.employee_id}
                </span>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* ── Tabs Navigation ────────────────────────────────────────── */}
      <Tabs defaultValue="overview" className="w-full">
        <TabsList className="grid w-full max-w-2xl grid-cols-4 mb-8">
          <TabsTrigger value="overview">
            <UserCircle2 className="h-4 w-4 mr-2 hidden sm:block" />
            Overview
          </TabsTrigger>
          <TabsTrigger value="documents">
            <FileText className="h-4 w-4 mr-2 hidden sm:block" />
            Documents
          </TabsTrigger>
          <TabsTrigger value="attendance">
            <Calendar className="h-4 w-4 mr-2 hidden sm:block" />
            Attendance
          </TabsTrigger>
          <TabsTrigger value="probation">
            <ShieldCheck className="h-4 w-4 mr-2 hidden sm:block" />
            Probation
          </TabsTrigger>
        </TabsList>
        
        <div className="mt-6">
          <TabsContent value="overview" className="m-0 focus-visible:outline-none focus-visible:ring-0">
            <OverviewTab profile={profile} onSaved={loadProfile} />
          </TabsContent>
          
          <TabsContent value="documents" className="m-0 focus-visible:outline-none focus-visible:ring-0">
            <DocumentsTab candidateId={candidate.id} />
          </TabsContent>
          
          <TabsContent value="attendance" className="m-0 focus-visible:outline-none focus-visible:ring-0">
            <AttendanceTab profile={profile} />
          </TabsContent>
          
          <TabsContent value="probation" className="m-0 focus-visible:outline-none focus-visible:ring-0">
            <ProbationTab profile={profile} />
          </TabsContent>
        </div>
      </Tabs>
    </div>
  );
}
