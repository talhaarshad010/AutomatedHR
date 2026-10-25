"use client";

import React from "react";
import { User, Phone, Mail, Building2, Briefcase, Clock, FileText } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmployeeProfile } from "@/lib/api/endpoints";

export function OverviewTab({ profile }: { profile: EmployeeProfile }) {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-6 animate-fade-in">
      {/* ── Personal Info ─────────────────────────────────────────── */}
      <Card className="shadow-sm border-0">
        <CardHeader>
          <CardTitle className="text-lg flex items-center gap-2">
            <User className="h-5 w-5 text-primary" />
            Personal Information
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <p className="text-sm text-muted-foreground">First Name</p>
              <p className="font-medium">{profile.candidate.first_name}</p>
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Last Name</p>
              <p className="font-medium">{profile.candidate.last_name}</p>
            </div>
            <div className="col-span-2">
              <p className="text-sm text-muted-foreground">Email</p>
              <div className="flex items-center gap-2">
                <Mail className="h-4 w-4 text-muted-foreground" />
                <p className="font-medium">{profile.candidate.email}</p>
              </div>
            </div>
            <div className="col-span-2">
              <p className="text-sm text-muted-foreground">Phone</p>
              <div className="flex items-center gap-2">
                <Phone className="h-4 w-4 text-muted-foreground" />
                <p className="font-medium">{profile.candidate.phone || "—"}</p>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* ── Employment Details ─────────────────────────────────────── */}
      <Card className="shadow-sm border-0">
        <CardHeader>
          <CardTitle className="text-lg flex items-center gap-2">
            <Briefcase className="h-5 w-5 text-primary" />
            Employment Details
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <p className="text-sm text-muted-foreground">Employee ID</p>
              <p className="font-mono font-medium">{profile.employee.employee_id}</p>
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Status</p>
              <p className="font-medium">{profile.employee.status}</p>
            </div>
            <div className="col-span-2">
              <p className="text-sm text-muted-foreground">Designation</p>
              <p className="font-medium">{profile.employee.designation}</p>
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Department</p>
              <div className="flex items-center gap-2">
                <Building2 className="h-4 w-4 text-muted-foreground" />
                <p className="font-medium">{profile.employee.department}</p>
              </div>
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Employment Type</p>
              <div className="flex items-center gap-2">
                <FileText className="h-4 w-4 text-muted-foreground" />
                <p className="font-medium">{profile.employee.employment_type}</p>
              </div>
            </div>
            <div className="col-span-2">
              <p className="text-sm text-muted-foreground">Joining Date</p>
              <div className="flex items-center gap-2">
                <Clock className="h-4 w-4 text-muted-foreground" />
                <p className="font-medium">
                  {new Date(profile.employee.joining_date).toLocaleDateString()}
                </p>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>
      
      {/* Leave Balances Summary */}
      <Card className="col-span-1 md:col-span-2 shadow-sm border-0">
        <CardHeader>
          <CardTitle className="text-lg flex items-center gap-2">
            <Clock className="h-5 w-5 text-primary" />
            Leave Balances
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {profile.leave_balances.map((balance, i) => (
              <div key={i} className="p-4 rounded-xl border bg-card">
                <p className="text-sm font-medium text-muted-foreground">{balance.leave_type}</p>
                <div className="mt-2 flex items-baseline gap-2">
                  <span className="text-2xl font-bold">{balance.remaining}</span>
                  <span className="text-sm text-muted-foreground">remaining</span>
                </div>
                <div className="w-full bg-secondary h-1.5 rounded-full mt-3 overflow-hidden">
                  <div 
                    className="bg-primary h-full transition-all duration-300"
                    style={{ width: `${(balance.used / balance.total_allocated) * 100}%` }}
                  />
                </div>
                <div className="flex justify-between mt-2 text-xs text-muted-foreground">
                  <span>{balance.used} used</span>
                  <span>{balance.total_allocated} total</span>
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
