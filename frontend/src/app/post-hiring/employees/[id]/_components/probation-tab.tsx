"use client";

import React from "react";
import { format } from "date-fns";
import { ShieldAlert, ShieldCheck, Clock, MessageSquare } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmployeeProfile } from "@/lib/api/endpoints";
import { EmptyState } from "@/components/ui/empty-state";

export function ProbationTab({ profile }: { profile: EmployeeProfile }) {
  const probation = profile.probation;

  if (!probation) {
    return (
      <EmptyState
        icon={<ShieldCheck className="h-8 w-8 text-emerald-500" />}
        title="No Active Probation"
        description="This employee is not currently on probation."
      />
    );
  }

  const getStatusIcon = (status: string) => {
    switch (status) {
      case "Confirmed":
        return <ShieldCheck className="h-6 w-6 text-emerald-500" />;
      case "Pending":
        return <Clock className="h-6 w-6 text-amber-500" />;
      case "Extended":
      case "Terminated":
      default:
        return <ShieldAlert className="h-6 w-6 text-red-500" />;
    }
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case "Confirmed":
        return "bg-emerald-100 text-emerald-800 border-emerald-200";
      case "Pending":
        return "bg-amber-100 text-amber-800 border-amber-200";
      case "Extended":
        return "bg-orange-100 text-orange-800 border-orange-200";
      case "Terminated":
        return "bg-red-100 text-red-800 border-red-200";
      default:
        return "bg-gray-100 text-gray-800 border-gray-200";
    }
  };

  const isCompleted = new Date(probation.end_date) < new Date();
  
  // Calculate progress
  const start = new Date(probation.start_date).getTime();
  const end = new Date(probation.end_date).getTime();
  const now = new Date().getTime();
  
  let progress = 0;
  if (now > end) progress = 100;
  else if (now > start) progress = ((now - start) / (end - start)) * 100;

  return (
    <div className="grid gap-6 animate-fade-in">
      <Card className="shadow-sm border-0 bg-gradient-to-br from-white to-slate-50/50">
        <CardHeader>
          <div className="flex items-center justify-between">
            <CardTitle className="text-xl flex items-center gap-2">
              {getStatusIcon(probation.final_status)}
              Probation Status
            </CardTitle>
            <span className={`px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider border ${getStatusColor(probation.final_status)}`}>
              {probation.final_status}
            </span>
          </div>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <p className="text-sm text-muted-foreground">Start Date</p>
              <p className="font-medium text-lg">
                {format(new Date(probation.start_date), "MMM d, yyyy")}
              </p>
            </div>
            <div>
              <p className="text-sm text-muted-foreground">End Date</p>
              <p className="font-medium text-lg">
                {format(new Date(probation.end_date), "MMM d, yyyy")}
              </p>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex justify-between text-sm">
              <span className="text-muted-foreground">Progress</span>
              <span className="font-medium">{Math.round(progress)}%</span>
            </div>
            <div className="w-full bg-secondary h-2.5 rounded-full overflow-hidden">
              <div 
                className={`h-full transition-all duration-500 ease-out ${progress === 100 ? 'bg-emerald-500' : 'bg-primary'}`}
                style={{ width: `${progress}%` }}
              />
            </div>
            <p className="text-xs text-muted-foreground mt-1">
              {isCompleted ? "Probation period has ended." : "Probation period is currently active."}
            </p>
          </div>
        </CardContent>
      </Card>

      {(probation.manager_feedback || probation.hr_feedback) && (
        <div className="grid md:grid-cols-2 gap-6">
          {probation.manager_feedback && (
            <Card className="shadow-sm border border-border/50">
              <CardHeader className="pb-3 border-b bg-muted/20">
                <CardTitle className="text-sm flex items-center gap-2 text-muted-foreground font-medium">
                  <MessageSquare className="h-4 w-4" />
                  Manager Feedback
                </CardTitle>
              </CardHeader>
              <CardContent className="pt-4">
                <p className="text-sm leading-relaxed">{probation.manager_feedback}</p>
              </CardContent>
            </Card>
          )}

          {probation.hr_feedback && (
            <Card className="shadow-sm border border-border/50">
              <CardHeader className="pb-3 border-b bg-muted/20">
                <CardTitle className="text-sm flex items-center gap-2 text-muted-foreground font-medium">
                  <MessageSquare className="h-4 w-4" />
                  HR Feedback
                </CardTitle>
              </CardHeader>
              <CardContent className="pt-4">
                <p className="text-sm leading-relaxed">{probation.hr_feedback}</p>
              </CardContent>
            </Card>
          )}
        </div>
      )}
    </div>
  );
}
