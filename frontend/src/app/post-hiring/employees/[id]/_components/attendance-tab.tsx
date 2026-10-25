"use client";

import React from "react";
import { format } from "date-fns";
import { Calendar, Clock } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { EmployeeProfile } from "@/lib/api/endpoints";

export function AttendanceTab({ profile }: { profile: EmployeeProfile }) {
  if (!profile.recent_attendance || profile.recent_attendance.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center p-8 text-center border-2 border-dashed rounded-lg text-muted-foreground">
        <Calendar className="h-8 w-8 mb-2 opacity-50" />
        <p>No recent attendance records found.</p>
      </div>
    );
  }

  const getStatusColor = (status: string) => {
    switch (status) {
      case "Present": return "text-emerald-600 bg-emerald-50";
      case "Absent": return "text-red-600 bg-red-50";
      case "Late": return "text-amber-600 bg-amber-50";
      case "Half-Day": return "text-blue-600 bg-blue-50";
      default: return "text-gray-600 bg-gray-50";
    }
  };

  return (
    <Card className="shadow-sm border-0 animate-fade-in">
      <CardContent className="p-0">
        <Table>
          <TableHeader>
            <TableRow className="bg-muted/30">
              <TableHead>Date</TableHead>
              <TableHead>Check In</TableHead>
              <TableHead>Check Out</TableHead>
              <TableHead>Status</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {profile.recent_attendance.map((record, i) => (
              <TableRow key={i}>
                <TableCell className="font-medium">
                  {format(new Date(record.date), "MMM d, yyyy")}
                </TableCell>
                <TableCell>
                  {record.check_in_time ? (
                    <span className="flex items-center gap-1.5 text-sm">
                      <Clock className="h-3.5 w-3.5 text-muted-foreground" />
                      {format(new Date(record.check_in_time), "h:mm a")}
                    </span>
                  ) : "—"}
                </TableCell>
                <TableCell>
                  {record.check_out_time ? (
                    <span className="flex items-center gap-1.5 text-sm">
                      <Clock className="h-3.5 w-3.5 text-muted-foreground" />
                      {format(new Date(record.check_out_time), "h:mm a")}
                    </span>
                  ) : "—"}
                </TableCell>
                <TableCell>
                  <span className={`px-2.5 py-1 rounded-full text-xs font-semibold ${getStatusColor(record.status)}`}>
                    {record.status}
                  </span>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}
