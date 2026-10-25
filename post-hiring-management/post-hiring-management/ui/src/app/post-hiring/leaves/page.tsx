"use client";

import React, { useState, useEffect, useCallback } from "react";
import { format } from "date-fns";
import { toast } from "sonner";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { 
  Calendar, Check, X, Plane, Plus, Loader2, User, Clock 
} from "lucide-react";

import { PageHeader } from "@/components/ui/page-header";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/ui/empty-state";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { StatusBadge } from "@/components/ui/status-badge";

import { 
  fetchLeaves, 
  createLeaveRequest, 
  approveLeave, 
  fetchEmployeeProfile,
  type LeaveRequest,
  type EmployeeProfile
} from "@/lib/api/endpoints";

// Dummy current employee ID
const CURRENT_EMPLOYEE_ID = "550e8400-e29b-41d4-a716-446655440000";

const leaveSchema = z.object({
  leave_type: z.enum(["Sick", "Casual", "Annual"]),
  start_date: z.string().min(1, "Start date is required"),
  end_date: z.string().min(1, "End date is required"),
  reason: z.string().min(10, "Reason must be at least 10 characters").max(500, "Reason is too long"),
}).refine((data) => new Date(data.end_date) >= new Date(data.start_date), {
  message: "End date cannot be before start date",
  path: ["end_date"],
});

type LeaveFormValues = z.infer<typeof leaveSchema>;

export default function LeavesPage() {
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  
  const [myProfile, setMyProfile] = useState<EmployeeProfile | null>(null);
  const [myLeaves, setMyLeaves] = useState<LeaveRequest[]>([]);
  const [pendingLeaves, setPendingLeaves] = useState<LeaveRequest[]>([]);
  
  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [profileData, leavesData] = await Promise.all([
        fetchEmployeeProfile(CURRENT_EMPLOYEE_ID).catch(() => null),
        fetchLeaves().catch(() => [])
      ]);
      
      setMyProfile(profileData);
      
      // Split leaves
      const myReqs = leavesData.filter(l => l.employee_id === CURRENT_EMPLOYEE_ID);
      const pendingReqs = leavesData.filter(l => l.status === "Pending");
      
      setMyLeaves(myReqs);
      setPendingLeaves(pendingReqs);
    } catch {
      toast.error("Failed to load leave data");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const {
    register,
    handleSubmit,
    setValue,
    watch,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<LeaveFormValues>({
    resolver: zodResolver(leaveSchema),
    defaultValues: {
      leave_type: "Casual",
    },
  });

  const onSubmit = async (data: LeaveFormValues) => {
    try {
      await createLeaveRequest({
        ...data,
      });
      toast.success("Leave request submitted successfully");
      reset();
      loadData();
    } catch (err: any) {
      toast.error(err.response?.data?.detail || "Failed to submit request");
    }
  };

  const handleAction = async (id: string, action: "Approved" | "Rejected") => {
    setActionLoading(id);
    try {
      await approveLeave(id, action);
      toast.success(`Leave request ${action.toLowerCase()}`);
      loadData();
    } catch (err: any) {
      toast.error(err.response?.data?.detail || `Failed to ${action.toLowerCase()} request`);
    } finally {
      setActionLoading(null);
    }
  };

  const renderLeaveList = (leaves: LeaveRequest[], isHrView = false) => {
    if (leaves.length === 0) {
      return (
        <EmptyState
          icon={<Plane className="h-8 w-8 text-muted-foreground" />}
          title="No leave requests"
          description={isHrView ? "No pending leave requests to review." : "You haven't submitted any leave requests yet."}
        />
      );
    }

    return (
      <div className="space-y-4 mt-4">
        {leaves.map((leave) => (
          <Card key={leave.id} className="border border-border/50 shadow-sm transition-all hover:shadow-md">
            <CardContent className="p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="flex items-start gap-4 flex-1">
                <div className={`h-12 w-12 rounded-xl flex items-center justify-center shrink-0
                  ${leave.leave_type === 'Sick' ? 'bg-rose-100 text-rose-600' : 
                    leave.leave_type === 'Casual' ? 'bg-blue-100 text-blue-600' : 'bg-emerald-100 text-emerald-600'}
                `}>
                  <Plane className="h-6 w-6" />
                </div>
                
                <div className="space-y-1 flex-1">
                  <div className="flex items-center justify-between">
                    <h4 className="font-semibold text-base">
                      {isHrView ? (leave.employee_name || `Employee (${leave.employee_id.split('-')[0]})`) : leave.leave_type + " Leave"}
                    </h4>
                    {!isHrView && <StatusBadge status={leave.status} />}
                  </div>
                  
                  {isHrView && (
                    <p className="text-sm font-medium text-primary flex items-center gap-1.5">
                      {leave.leave_type} Leave
                    </p>
                  )}
                  
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground mt-1">
                    <span className="flex items-center gap-1">
                      <Calendar className="h-3.5 w-3.5" />
                      {format(new Date(leave.start_date), "MMM d")} - {format(new Date(leave.end_date), "MMM d, yyyy")}
                    </span>
                    <span className="flex items-center gap-1">
                      <Clock className="h-3.5 w-3.5" />
                      Applied: {format(new Date(leave.created_at), "MMM d")}
                    </span>
                  </div>
                  <p className="text-sm mt-2 text-foreground/80 line-clamp-2">
                    <span className="font-medium mr-1">Reason:</span>
                    {leave.reason}
                  </p>
                </div>
              </div>

              {isHrView && leave.status === "Pending" && (
                <div className="flex md:flex-col gap-2 shrink-0">
                  <Button
                    size="sm"
                    className="bg-emerald-600 hover:bg-emerald-700 text-white w-full md:w-auto"
                    onClick={() => handleAction(leave.id, "Approved")}
                    disabled={actionLoading === leave.id}
                  >
                    {actionLoading === leave.id ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Check className="mr-2 h-4 w-4" />}
                    Approve
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="text-rose-600 hover:text-rose-700 hover:bg-rose-50 border-rose-200 w-full md:w-auto"
                    onClick={() => handleAction(leave.id, "Rejected")}
                    disabled={actionLoading === leave.id}
                  >
                    {actionLoading === leave.id ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <X className="mr-2 h-4 w-4" />}
                    Reject
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>
        ))}
      </div>
    );
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-10 w-48 mb-6" />
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <Skeleton className="h-[200px] rounded-xl md:col-span-1" />
          <Skeleton className="h-[400px] rounded-xl md:col-span-2" />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-fade-in max-w-6xl mx-auto">
      <PageHeader
        title="Leave Management"
        description="Request time off and manage employee leave requests"
        icon={Plane}
      />

      <Tabs defaultValue="my-leaves" className="w-full">
        <TabsList className="grid w-full max-w-md grid-cols-2 mb-6">
          <TabsTrigger value="my-leaves">
            <User className="h-4 w-4 mr-2" />
            My Leaves
          </TabsTrigger>
          <TabsTrigger value="hr-view">
            <Check className="h-4 w-4 mr-2" />
            HR Approvals
          </TabsTrigger>
        </TabsList>
        
        {/* ── Employee View ───────────────────────────────────────── */}
        <TabsContent value="my-leaves" className="m-0 space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-6">
            
            {/* Left Column: Balances & Request Form */}
            <div className="md:col-span-5 space-y-6">
              
              {/* Balances */}
              <div className="grid grid-cols-3 gap-3">
                {myProfile?.leave_balances?.map((b) => (
                  <Card key={b.leave_type} className="border-0 shadow-sm bg-gradient-to-br from-card to-muted/50 text-center py-4">
                    <p className="text-sm font-medium text-muted-foreground">{b.leave_type}</p>
                    <p className="text-3xl font-bold mt-1 text-primary">{b.remaining}</p>
                    <p className="text-[10px] text-muted-foreground uppercase mt-1 tracking-wider">Remaining</p>
                  </Card>
                ))}
              </div>

              {/* Request Form */}
              <Card className="border-0 shadow-sm">
                <CardHeader>
                  <CardTitle className="text-lg flex items-center gap-2">
                    <Plus className="h-5 w-5 text-primary" /> Request Leave
                  </CardTitle>
                  <CardDescription>Submit a new time-off request</CardDescription>
                </CardHeader>
                <CardContent>
                  <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
                    <div className="space-y-2">
                      <Label>Leave Type</Label>
                      <Select
                        defaultValue="Casual"
                        onValueChange={(val) => setValue("leave_type", val as any)}
                      >
                        <SelectTrigger>
                          <SelectValue placeholder="Select type" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="Sick">Sick Leave</SelectItem>
                          <SelectItem value="Casual">Casual Leave</SelectItem>
                          <SelectItem value="Annual">Annual Leave</SelectItem>
                        </SelectContent>
                      </Select>
                      {errors.leave_type && (
                        <p className="text-xs text-red-500">{errors.leave_type.message}</p>
                      )}
                    </div>
                    
                    <div className="grid grid-cols-2 gap-4">
                      <div className="space-y-2">
                        <Label>Start Date</Label>
                        <Input type="date" {...register("start_date")} />
                        {errors.start_date && (
                          <p className="text-xs text-red-500">{errors.start_date.message}</p>
                        )}
                      </div>
                      <div className="space-y-2">
                        <Label>End Date</Label>
                        <Input type="date" {...register("end_date")} />
                        {errors.end_date && (
                          <p className="text-xs text-red-500">{errors.end_date.message}</p>
                        )}
                      </div>
                    </div>

                    <div className="space-y-2">
                      <Label>Reason</Label>
                      <textarea
                        {...register("reason")}
                        className="flex min-h-[100px] w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
                        placeholder="Briefly explain your reason for requesting leave..."
                      />
                      {errors.reason && (
                        <p className="text-xs text-red-500">{errors.reason.message}</p>
                      )}
                    </div>

                    <Button type="submit" className="w-full" disabled={isSubmitting}>
                      {isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                      Submit Request
                    </Button>
                  </form>
                </CardContent>
              </Card>
            </div>

            {/* Right Column: Leave History */}
            <div className="md:col-span-7">
              <Card className="border-0 shadow-sm h-full">
                <CardHeader>
                  <CardTitle className="text-lg">My Leave History</CardTitle>
                  <CardDescription>Track the status of your past requests</CardDescription>
                </CardHeader>
                <CardContent>
                  {renderLeaveList(myLeaves)}
                </CardContent>
              </Card>
            </div>
          </div>
        </TabsContent>
        
        {/* ── HR View ────────────────────────────────────────────── */}
        <TabsContent value="hr-view" className="m-0">
          <Card className="border-0 shadow-sm">
            <CardHeader>
              <CardTitle className="text-lg">Pending Leave Approvals</CardTitle>
              <CardDescription>Review and manage employee leave requests</CardDescription>
            </CardHeader>
            <CardContent>
              {renderLeaveList(pendingLeaves, true)}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
