"use client";

import React, { useState, useEffect, useCallback } from "react";
import { format } from "date-fns";
import { toast } from "sonner";
import { Calendar, Clock, Download, Filter, Search, User, LogIn, LogOut, Loader2 } from "lucide-react";

import { PageHeader } from "@/components/ui/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";

import { fetchAttendance, checkIn, checkOut, fetchDirectory, type Employee } from "@/lib/api/endpoints";
import { useAuth } from "@/lib/auth";

// Dummy employee ID for demonstration (Current user)

interface AttendanceRecord {
  id: string;
  employee_id: string;
  date: string;
  check_in_time?: string;
  check_out_time?: string;
  status: string;
}

export default function AttendancePage() {
  const { me } = useAuth();
  const isEmployee = me?.role === "employee";
  const employeeId = me?.employee?.id ?? "";
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState<"in" | "out" | null>(null);
  
  const [attendanceLogs, setAttendanceLogs] = useState<AttendanceRecord[]>([]);
  const [employees, setEmployees] = useState<Record<string, Employee>>({});
  
  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [attData, dirData] = await Promise.all([
        fetchAttendance({ limit: 50 } as any),
        // Employees can't read the directory; they only see their own log
        isEmployee ? Promise.resolve({ employees: [], total: 0 }) : fetchDirectory({ limit: 100 })
      ]);
      
      setAttendanceLogs(attData as unknown as AttendanceRecord[]);
      
      const empMap: Record<string, Employee> = {};
      dirData.employees.forEach(emp => {
        empMap[emp.id] = emp;
      });
      setEmployees(empMap);
    } catch {
      toast.error("Failed to load attendance records.");
    } finally {
      setLoading(false);
    }
  }, [isEmployee]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleCheckIn = async () => {
    setActionLoading("in");
    try {
      await checkIn(employeeId);
      toast.success("Checked in successfully!");
      loadData();
    } catch (err: any) {
      toast.error(err.message || "Failed to check in");
    } finally {
      setActionLoading(null);
    }
  };

  const handleCheckOut = async () => {
    setActionLoading("out");
    try {
      await checkOut(employeeId);
      toast.success("Checked out successfully!");
      loadData();
    } catch (err: any) {
      toast.error(err.message || "Failed to check out");
    } finally {
      setActionLoading(null);
    }
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case "Present": return "text-emerald-600 bg-emerald-50 border-emerald-200";
      case "Absent": return "text-red-600 bg-red-50 border-red-200";
      case "Late": return "text-amber-600 bg-amber-50 border-amber-200";
      case "Leave": return "text-blue-600 bg-blue-50 border-blue-200";
      default: return "text-gray-600 bg-gray-50 border-gray-200";
    }
  };

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <PageHeader
          title="Attendance Log"
          description="View and manage daily attendance records"
          icon={Calendar}
        />
        
        {isEmployee && <div className="flex items-center gap-3">
          <Button 
            onClick={handleCheckIn} 
            disabled={actionLoading !== null}
            className="bg-emerald-600 hover:bg-emerald-700 text-white"
          >
            {actionLoading === "in" ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <LogIn className="mr-2 h-4 w-4" />}
            Check In
          </Button>
          <Button 
            onClick={handleCheckOut} 
            disabled={actionLoading !== null}
            variant="outline"
          >
            {actionLoading === "out" ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <LogOut className="mr-2 h-4 w-4" />}
            Check Out
          </Button>
        </div>}
      </div>

      <Card className="border-0 shadow-sm">
        <CardContent className="flex flex-col sm:flex-row items-start sm:items-center gap-3 p-4">
          <div className="relative flex-1 max-w-md">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search employee..."
              className="pl-9"
            />
          </div>
          <div className="flex items-center gap-2">
            <Button variant="outline">
              <Filter className="mr-2 h-4 w-4" /> Filter
            </Button>
            <Button variant="outline">
              <Download className="mr-2 h-4 w-4" /> Export
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card className="border-0 shadow-sm">
        <CardContent className="p-0">
          {loading ? (
            <div className="p-4 space-y-4">
              {[...Array(5)].map((_, i) => (
                <Skeleton key={i} className="h-12 w-full" />
              ))}
            </div>
          ) : attendanceLogs.length === 0 ? (
            <EmptyState
              icon={<Clock className="h-8 w-8 text-muted-foreground" />}
              title="No records found"
              description="There are no attendance records for the selected period."
            />
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader className="bg-muted/30">
                  <TableRow>
                    <TableHead>Date</TableHead>
                    <TableHead>Employee</TableHead>
                    <TableHead>Check In</TableHead>
                    <TableHead>Check Out</TableHead>
                    <TableHead>Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {attendanceLogs.map((log) => {
                    const emp = employees[log.employee_id];
                    return (
                      <TableRow key={log.id}>
                        <TableCell className="font-medium whitespace-nowrap">
                          {format(new Date(log.date), "MMM d, yyyy")}
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center gap-2">
                            <div className="h-8 w-8 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
                              <User className="h-4 w-4 text-primary" />
                            </div>
                            <div>
                              <p className="font-medium text-sm">
                                {emp ? `${emp.first_name} ${emp.last_name}` : log.employee_id.split("-")[0]}
                              </p>
                              {emp && (
                                <p className="text-xs text-muted-foreground">{emp.designation}</p>
                              )}
                            </div>
                          </div>
                        </TableCell>
                        <TableCell>
                          {log.check_in_time ? (
                            <span className="flex items-center gap-1.5 text-sm">
                              <Clock className="h-3.5 w-3.5 text-muted-foreground" />
                              {format(new Date(log.check_in_time), "h:mm a")}
                            </span>
                          ) : <span className="text-muted-foreground">—</span>}
                        </TableCell>
                        <TableCell>
                          {log.check_out_time ? (
                            <span className="flex items-center gap-1.5 text-sm">
                              <Clock className="h-3.5 w-3.5 text-muted-foreground" />
                              {format(new Date(log.check_out_time), "h:mm a")}
                            </span>
                          ) : <span className="text-muted-foreground">—</span>}
                        </TableCell>
                        <TableCell>
                          <span className={`px-2.5 py-1 rounded-full text-xs font-semibold border ${getStatusColor(log.status)}`}>
                            {log.status}
                          </span>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
