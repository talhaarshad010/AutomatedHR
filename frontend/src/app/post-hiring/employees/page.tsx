"use client";

import React, { useState, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import { Users, Search, Filter, Loader2, Building2, Briefcase, ChevronRight } from "lucide-react";

import { PageHeader } from "@/components/ui/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/ui/empty-state";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Button } from "@/components/ui/button";

import { fetchDirectory, type Employee } from "@/lib/api/endpoints";

function useDebounce<T>(value: T, delay: number): T {
  const [debouncedValue, setDebouncedValue] = useState<T>(value);
  useEffect(() => {
    const handler = setTimeout(() => {
      setDebouncedValue(value);
    }, delay);
    return () => clearTimeout(handler);
  }, [value, delay]);
  return debouncedValue;
}

export default function EmployeesPage() {
  const router = useRouter();
  
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebounce(search, 500);
  const [department, setDepartment] = useState<string>("all");
  
  const loadEmployees = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchDirectory({
        search: debouncedSearch || undefined,
        department: department !== "all" ? department : undefined,
        limit: 50,
        offset: 0,
      });
      setEmployees(data.employees);
      setTotal(data.total);
    } catch {
      // API error handled gracefully
    } finally {
      setLoading(false);
    }
  }, [debouncedSearch, department]);

  useEffect(() => {
    loadEmployees();
  }, [loadEmployees]);

  const getStatusColor = (status: string) => {
    switch (status) {
      case "Active":
        return "bg-emerald-100 text-emerald-800 border-emerald-200";
      case "Probation":
        return "bg-blue-100 text-blue-800 border-blue-200";
      case "Terminated":
        return "bg-red-100 text-red-800 border-red-200";
      default:
        return "bg-gray-100 text-gray-800 border-gray-200";
    }
  };

  const getInitials = (first?: string, last?: string) => {
    if (!first && !last) return "?";
    return `${first?.[0] || ""}${last?.[0] || ""}`.toUpperCase();
  };

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <PageHeader
          title="Employees"
          description="Search employees and open a profile to view or edit details."
          icon={Users}
        />
        
        <div className="flex items-center gap-2 text-sm text-muted-foreground bg-white px-4 py-2 rounded-lg border shadow-sm">
          <Users className="h-4 w-4 text-primary" />
          <span className="font-semibold text-foreground">{total}</span> Total Employees
        </div>
      </div>

      <Card className="border-0 shadow-sm">
        <CardContent className="flex flex-col sm:flex-row items-start sm:items-center gap-3 p-4">
          <div className="relative flex-1 w-full max-w-md">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search by name, email, or ID..."
              className="pl-9"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          <div className="flex items-center gap-2 w-full sm:w-auto">
            <Filter className="h-4 w-4 text-muted-foreground shrink-0 hidden sm:block" />
            <Select value={department} onValueChange={setDepartment}>
              <SelectTrigger className="w-[160px]">
                <SelectValue placeholder="Department" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Departments</SelectItem>
                <SelectItem value="Engineering">Engineering</SelectItem>
                <SelectItem value="Product">Product</SelectItem>
                <SelectItem value="Design">Design</SelectItem>
                <SelectItem value="HR">HR</SelectItem>
                <SelectItem value="Sales">Sales</SelectItem>
                <SelectItem value="Marketing">Marketing</SelectItem>
              </SelectContent>
            </Select>
            <Button variant="outline" onClick={loadEmployees} size="icon" title="Refresh">
              <Loader2 className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            </Button>
          </div>
        </CardContent>
      </Card>

      {loading && employees.length === 0 ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {[...Array(8)].map((_, i) => (
            <Card key={i} className="border-0 shadow-sm">
              <CardContent className="p-6">
                <div className="flex flex-col items-center text-center space-y-4">
                  <Skeleton className="h-20 w-20 rounded-full" />
                  <div className="space-y-2 w-full">
                    <Skeleton className="h-5 w-3/4 mx-auto" />
                    <Skeleton className="h-4 w-1/2 mx-auto" />
                  </div>
                  <div className="flex gap-2 justify-center w-full mt-2">
                    <Skeleton className="h-6 w-20 rounded-full" />
                    <Skeleton className="h-6 w-20 rounded-full" />
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      ) : employees.length === 0 ? (
        <EmptyState
          icon={<Users className="h-8 w-8 text-muted-foreground" />}
          title="No employees found"
          description="Try adjusting your search query or department filter."
        />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {employees.map((emp) => (
            <Card 
              key={emp.id} 
              className="border border-border/50 shadow-sm card-hover cursor-pointer overflow-hidden group"
              onClick={() => router.push(`/post-hiring/employees/${emp.id}`)}
            >
              {/* Colored top bar based on department */}
              <div className="h-2 w-full bg-gradient-to-r from-purple-400 to-blue-400 opacity-70 group-hover:opacity-100 transition-opacity" />
              
              <CardContent className="p-6 relative">
                {/* Status Badge */}
                <div className="absolute top-4 right-4">
                  <span className={`text-[10px] font-bold uppercase tracking-wider px-2 py-1 rounded border ${getStatusColor(emp.status)}`}>
                    {emp.status}
                  </span>
                </div>

                <div className="flex flex-col items-center text-center mt-2">
                  <Avatar className="h-20 w-20 border-4 border-white shadow-sm mb-4">
                    <AvatarImage src={`https://api.dicebear.com/7.x/initials/svg?seed=${emp.first_name} ${emp.last_name}`} />
                    <AvatarFallback className="bg-primary/5 text-primary text-xl font-bold">
                      {getInitials(emp.first_name, emp.last_name)}
                    </AvatarFallback>
                  </Avatar>
                  
                  <h3 className="font-semibold text-lg line-clamp-1">
                    {emp.first_name} {emp.last_name}
                  </h3>
                  <p className="text-sm text-muted-foreground flex items-center justify-center gap-1.5 mt-1">
                    <Briefcase className="h-3.5 w-3.5" />
                    <span className="line-clamp-1">{emp.designation}</span>
                  </p>
                  
                  <div className="flex items-center gap-2 mt-4 w-full">
                    <div className="flex-1 flex items-center justify-center gap-1.5 text-xs bg-muted/50 rounded-md py-1.5 px-2 border">
                      <Building2 className="h-3 w-3 text-muted-foreground" />
                      <span className="font-medium text-muted-foreground">{emp.department}</span>
                    </div>
                  </div>

                  {/* Hover Action */}
                  <div className="w-full mt-4 pt-4 border-t opacity-0 group-hover:opacity-100 transition-opacity flex justify-center">
                    <span className="text-sm font-medium text-primary flex items-center">
                      View Profile <ChevronRight className="h-4 w-4 ml-1" />
                    </span>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
