"use client";

import React, { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { DragDropContext, Droppable, Draggable, DropResult } from "@hello-pangea/dnd";
import { format } from "date-fns";
import {
  KanbanSquare,
  Clock,
  CheckCircle2,
  MoreVertical,
  Calendar,
  User,
  Shield,
  Laptop,
  Briefcase,
  Loader2,
  AlertCircle
} from "lucide-react";

import { PageHeader } from "@/components/ui/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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

import {
  fetchOnboardingTasks,
  updateOnboardingTask,
  type OnboardingTask,
} from "@/lib/api/endpoints";

type ColumnStatus = "Pending" | "In Progress" | "Completed";

interface Column {
  id: ColumnStatus;
  title: string;
  tasks: OnboardingTask[];
}

const COLUMNS: { id: ColumnStatus; title: string; color: string }[] = [
  { id: "Pending", title: "Pending", color: "bg-amber-100/50 border-amber-200" },
  { id: "In Progress", title: "In Progress", color: "bg-blue-100/50 border-blue-200" },
  { id: "Completed", title: "Completed", color: "bg-emerald-100/50 border-emerald-200" },
];

function getCategoryIcon(category: string) {
  switch (category) {
    case "HR":
      return <Shield className="h-3 w-3 mr-1" />;
    case "IT":
      return <Laptop className="h-3 w-3 mr-1" />;
    case "Manager":
      return <Briefcase className="h-3 w-3 mr-1" />;
    case "Employee":
    default:
      return <User className="h-3 w-3 mr-1" />;
  }
}

function getCategoryBadgeVariant(category: string) {
  switch (category) {
    case "HR":
      return "destructive";
    case "IT":
      return "default";
    case "Manager":
      return "warning";
    case "Employee":
    default:
      return "secondary";
  }
}

export default function OnboardingPage() {
  const [loading, setLoading] = useState(true);
  const [columns, setColumns] = useState<Record<ColumnStatus, Column>>({
    Pending: { id: "Pending", title: "Pending", tasks: [] },
    "In Progress": { id: "In Progress", title: "In Progress", tasks: [] },
    Completed: { id: "Completed", title: "Completed", tasks: [] },
  });
  
  const [categoryFilter, setCategoryFilter] = useState<string>("all");

  const loadTasks = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchOnboardingTasks();
      
      const newColumns: Record<ColumnStatus, Column> = {
        Pending: { id: "Pending", title: "Pending", tasks: [] },
        "In Progress": { id: "In Progress", title: "In Progress", tasks: [] },
        Completed: { id: "Completed", title: "Completed", tasks: [] },
      };

      data.forEach((task) => {
        if (newColumns[task.status]) {
          newColumns[task.status].tasks.push(task);
        }
      });

      setColumns(newColumns);
    } catch {
      toast.error("Failed to fetch onboarding tasks.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadTasks();
  }, [loadTasks]);

  const handleDragEnd = async (result: DropResult) => {
    const { destination, source, draggableId } = result;

    if (!destination) return;
    
    // Dropped in the same spot
    if (
      destination.droppableId === source.droppableId &&
      destination.index === source.index
    ) {
      return;
    }

    const sourceColId = source.droppableId as ColumnStatus;
    const destColId = destination.droppableId as ColumnStatus;
    
    // Create new objects for optimistic update
    const sourceCol = columns[sourceColId];
    const destCol = columns[destColId];
    
    const sourceTasks = [...sourceCol.tasks];
    const destTasks = sourceColId === destColId ? sourceTasks : [...destCol.tasks];
    
    const [movedTask] = sourceTasks.splice(source.index, 1);
    
    // If we're filtering, finding the true destination index would be complex, 
    // but the backend will just update the status anyway.
    
    const optimisticTask = { ...movedTask, status: destColId };
    destTasks.splice(destination.index, 0, optimisticTask);
    
    const newColumns = {
      ...columns,
      [sourceColId]: { ...sourceCol, tasks: sourceTasks },
      [destColId]: { ...destCol, tasks: destTasks },
    };

    setColumns(newColumns);
    
    if (sourceColId !== destColId) {
      try {
        await updateOnboardingTask(draggableId, { status: destColId });
        toast.success(`Task moved to ${destColId}`);
      } catch {
        toast.error("Failed to update task status. Reverting.");
        // Revert to original state
        setColumns(columns);
      }
    }
  };

  const filteredColumns = Object.entries(columns).reduce((acc, [key, column]) => {
    acc[key as ColumnStatus] = {
      ...column,
      tasks: column.tasks.filter((task) => 
        categoryFilter === "all" || task.category === categoryFilter
      ),
    };
    return acc;
  }, {} as Record<ColumnStatus, Column>);

  return (
    <div className="space-y-6 animate-fade-in flex flex-col h-[calc(100vh-100px)]">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <PageHeader
          title="Onboarding Board"
          description="Track and manage new hire onboarding tasks"
          icon={KanbanSquare}
        />
        
        <div className="flex items-center gap-2">
          <Select value={categoryFilter} onValueChange={setCategoryFilter}>
            <SelectTrigger className="w-[150px]">
              <SelectValue placeholder="Filter by Role" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Roles</SelectItem>
              <SelectItem value="HR">HR</SelectItem>
              <SelectItem value="IT">IT</SelectItem>
              <SelectItem value="Manager">Manager</SelectItem>
              <SelectItem value="Employee">Employee</SelectItem>
            </SelectContent>
          </Select>
          <Button variant="outline" onClick={loadTasks} size="icon" title="Refresh">
            <Clock className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 flex-1 min-h-0">
          {[1, 2, 3].map((i) => (
            <div key={i} className="bg-muted/30 rounded-xl p-4 border flex flex-col gap-4">
              <Skeleton className="h-6 w-32" />
              <Skeleton className="h-32 w-full rounded-lg" />
              <Skeleton className="h-32 w-full rounded-lg" />
            </div>
          ))}
        </div>
      ) : (
        <DragDropContext onDragEnd={handleDragEnd}>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 flex-1 min-h-0 pb-4 overflow-x-auto">
            {COLUMNS.map((col) => {
              const columnData = filteredColumns[col.id];
              return (
                <div key={col.id} className="flex flex-col h-full min-w-[300px]">
                  <div className={`mb-3 p-3 rounded-lg border ${col.color} flex items-center justify-between`}>
                    <h3 className="font-semibold">{col.title}</h3>
                    <Badge variant="secondary" className="bg-white/50">
                      {columnData.tasks.length}
                    </Badge>
                  </div>
                  
                  <Droppable droppableId={col.id}>
                    {(provided, snapshot) => (
                      <div
                        ref={provided.innerRef}
                        {...provided.droppableProps}
                        className={`flex-1 overflow-y-auto rounded-xl transition-colors p-2 -mx-2
                          ${snapshot.isDraggingOver ? "bg-muted/50" : ""}
                        `}
                      >
                        {columnData.tasks.map((task, index) => (
                          <Draggable key={task.id} draggableId={task.id} index={index}>
                            {(provided, snapshot) => (
                              <Card
                                ref={provided.innerRef}
                                {...provided.draggableProps}
                                {...provided.dragHandleProps}
                                className={`mb-3 shadow-sm border ${snapshot.isDragging ? "shadow-lg ring-2 ring-primary/20 rotate-1" : "hover:border-primary/30"}`}
                              >
                                <CardContent className="p-4 flex flex-col gap-3">
                                  <div className="flex justify-between items-start gap-2">
                                    <Badge variant={getCategoryBadgeVariant(task.category) as any} className="text-[10px] uppercase font-bold tracking-wider">
                                      {getCategoryIcon(task.category)}
                                      {task.category}
                                    </Badge>
                                    <Button variant="ghost" size="icon" className="h-6 w-6 -mt-1 -mr-2 text-muted-foreground">
                                      <MoreVertical className="h-4 w-4" />
                                    </Button>
                                  </div>
                                  
                                  <div>
                                    <h4 className="font-medium text-sm mb-1 leading-snug">{task.task_name}</h4>
                                    <p className="text-xs text-muted-foreground flex items-center">
                                      <User className="h-3 w-3 mr-1 inline" />
                                      {task.candidate_name || "Unknown Candidate"}
                                    </p>
                                  </div>
                                  
                                  <div className="flex items-center justify-between mt-1 pt-3 border-t">
                                    <div className="flex items-center text-xs text-muted-foreground">
                                      <Calendar className="h-3 w-3 mr-1" />
                                      {format(new Date(task.due_date), "MMM d")}
                                    </div>
                                    {task.status === "Completed" && task.completion_date && (
                                      <div className="flex items-center text-xs text-emerald-600">
                                        <CheckCircle2 className="h-3 w-3 mr-1" />
                                        {format(new Date(task.completion_date), "MMM d")}
                                      </div>
                                    )}
                                  </div>
                                </CardContent>
                              </Card>
                            )}
                          </Draggable>
                        ))}
                        {provided.placeholder}
                        
                        {columnData.tasks.length === 0 && !snapshot.isDraggingOver && (
                          <div className="h-32 flex flex-col items-center justify-center text-muted-foreground border-2 border-dashed rounded-lg border-muted/50 mt-2">
                            <AlertCircle className="h-5 w-5 mb-2 opacity-50" />
                            <p className="text-xs">No tasks</p>
                          </div>
                        )}
                      </div>
                    )}
                  </Droppable>
                </div>
              );
            })}
          </div>
        </DragDropContext>
      )}
    </div>
  );
}
