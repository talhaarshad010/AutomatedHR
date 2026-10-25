"use client";

import React, { useState, useEffect, useCallback } from "react";
import { format } from "date-fns";
import { toast } from "sonner";
import { 
  ShieldAlert, ShieldCheck, Clock, Search, MoreHorizontal, User,
  FileEdit, Loader2
} from "lucide-react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";

import { PageHeader } from "@/components/ui/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusBadge } from "@/components/ui/status-badge";

import { fetchProbations, reviewProbation, fetchDirectory, type Employee } from "@/lib/api/endpoints";

interface ProbationRecord {
  id: string;
  employee_id: string;
  start_date: string;
  end_date: string;
  final_status: string;
  manager_feedback?: string;
  hr_feedback?: string;
}

const reviewSchema = z.object({
  final_status: z.enum(["Pending", "Confirmed", "Extended", "Terminated"]),
  manager_feedback: z.string().optional(),
  hr_feedback: z.string().optional(),
});

type ReviewFormValues = z.infer<typeof reviewSchema>;

export default function ProbationPage() {
  const [loading, setLoading] = useState(true);
  const [probations, setProbations] = useState<ProbationRecord[]>([]);
  const [employees, setEmployees] = useState<Record<string, Employee>>({});
  
  const [search, setSearch] = useState("");
  
  const [reviewModalOpen, setReviewModalOpen] = useState(false);
  const [selectedProbation, setSelectedProbation] = useState<ProbationRecord | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [probData, dirData] = await Promise.all([
        fetchProbations(),
        fetchDirectory({ limit: 100 })
      ]);
      
      setProbations(probData);
      
      const empMap: Record<string, Employee> = {};
      dirData.employees.forEach(emp => {
        empMap[emp.id] = emp;
      });
      setEmployees(empMap);
    } catch {
      toast.error("Failed to load probation records.");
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
    reset,
    formState: { isSubmitting },
  } = useForm<ReviewFormValues>({
    resolver: zodResolver(reviewSchema),
  });

  const handleOpenReview = (probation: ProbationRecord) => {
    setSelectedProbation(probation);
    reset({
      final_status: probation.final_status as any,
      manager_feedback: probation.manager_feedback || "",
      hr_feedback: probation.hr_feedback || "",
    });
    setReviewModalOpen(true);
  };

  const onSubmitReview = async (data: ReviewFormValues) => {
    if (!selectedProbation) return;
    try {
      await reviewProbation(selectedProbation.id, data);
      toast.success("Probation review updated successfully");
      setReviewModalOpen(false);
      loadData();
    } catch (err: any) {
      toast.error(err.response?.data?.detail || "Failed to update review");
    }
  };

  // Basic search filter
  const filteredProbations = probations.filter(p => {
    if (!search) return true;
    const emp = employees[p.employee_id];
    if (!emp) return false;
    const fullName = `${emp.first_name} ${emp.last_name}`.toLowerCase();
    return fullName.includes(search.toLowerCase());
  });

  return (
    <div className="space-y-6 animate-fade-in max-w-7xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <PageHeader
          title="Probation Management"
          description="Track and review employee probation periods"
          icon={ShieldAlert}
        />
      </div>

      <Card className="border-0 shadow-sm">
        <CardContent className="flex flex-col sm:flex-row items-start sm:items-center gap-3 p-4">
          <div className="relative flex-1 w-full max-w-md">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search by employee name..."
              className="pl-9"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </CardContent>
      </Card>

      <Card className="border-0 shadow-sm">
        <CardContent className="p-0">
          {loading ? (
            <div className="p-4 space-y-4">
              {[...Array(5)].map((_, i) => (
                <Skeleton key={i} className="h-16 w-full" />
              ))}
            </div>
          ) : filteredProbations.length === 0 ? (
            <EmptyState
              icon={<ShieldCheck className="h-8 w-8 text-muted-foreground" />}
              title="No probation records found"
              description="There are no active or past probation records to display."
            />
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader className="bg-muted/30">
                  <TableRow>
                    <TableHead>Employee</TableHead>
                    <TableHead>Start Date</TableHead>
                    <TableHead>End Date</TableHead>
                    <TableHead>Duration</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredProbations.map((prob) => {
                    const emp = employees[prob.employee_id];
                    const endDate = new Date(prob.end_date);
                    const now = new Date();
                    const daysRemaining = Math.ceil((endDate.getTime() - now.getTime()) / (1000 * 3600 * 24));
                    
                    return (
                      <TableRow key={prob.id} className="group">
                        <TableCell>
                          <div className="flex items-center gap-3">
                            <div className="h-10 w-10 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
                              <User className="h-5 w-5 text-primary" />
                            </div>
                            <div>
                              <p className="font-semibold">
                                {emp ? `${emp.first_name} ${emp.last_name}` : "Unknown"}
                              </p>
                              {emp && (
                                <p className="text-xs text-muted-foreground">{emp.designation} • {emp.department}</p>
                              )}
                            </div>
                          </div>
                        </TableCell>
                        <TableCell className="text-muted-foreground">
                          {format(new Date(prob.start_date), "MMM d, yyyy")}
                        </TableCell>
                        <TableCell className="font-medium">
                          {format(endDate, "MMM d, yyyy")}
                        </TableCell>
                        <TableCell>
                          {prob.final_status === "Pending" ? (
                            daysRemaining > 0 ? (
                              <span className="text-xs font-medium px-2 py-1 bg-amber-50 text-amber-700 rounded-full border border-amber-200 flex items-center gap-1 w-fit">
                                <Clock className="h-3 w-3" /> {daysRemaining} days left
                              </span>
                            ) : (
                              <span className="text-xs font-medium px-2 py-1 bg-red-50 text-red-700 rounded-full border border-red-200">
                                Overdue
                              </span>
                            )
                          ) : (
                            <span className="text-muted-foreground text-sm">—</span>
                          )}
                        </TableCell>
                        <TableCell>
                          <StatusBadge status={prob.final_status} />
                        </TableCell>
                        <TableCell className="text-right">
                          <Button 
                            variant="outline" 
                            size="sm"
                            className="opacity-0 group-hover:opacity-100 transition-opacity"
                            onClick={() => handleOpenReview(prob)}
                          >
                            <FileEdit className="mr-2 h-4 w-4" /> Review
                          </Button>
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

      <Dialog open={reviewModalOpen} onOpenChange={setReviewModalOpen}>
        <DialogContent className="sm:max-w-[550px]">
          <DialogHeader>
            <DialogTitle>Probation Review</DialogTitle>
            <DialogDescription>
              Submit feedback and update the final probation status for this employee.
            </DialogDescription>
          </DialogHeader>
          
          <form onSubmit={handleSubmit(onSubmitReview)} className="space-y-6 mt-2">
            <div className="space-y-2">
              <Label>Final Status</Label>
              <Select
                defaultValue={selectedProbation?.final_status}
                onValueChange={(val) => setValue("final_status", val as any)}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select outcome" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Pending">Pending</SelectItem>
                  <SelectItem value="Confirmed">Confirmed</SelectItem>
                  <SelectItem value="Extended">Extended</SelectItem>
                  <SelectItem value="Terminated">Terminated</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label>Manager Feedback</Label>
              <textarea
                {...register("manager_feedback")}
                className="flex min-h-[100px] w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                placeholder="Enter manager's assessment and remarks..."
              />
            </div>

            <div className="space-y-2">
              <Label>HR Feedback</Label>
              <textarea
                {...register("hr_feedback")}
                className="flex min-h-[100px] w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                placeholder="Enter HR administrative remarks..."
              />
            </div>

            <div className="flex justify-end gap-3 pt-4 border-t">
              <Button 
                type="button" 
                variant="outline" 
                onClick={() => setReviewModalOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={isSubmitting}>
                {isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Save Review
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
