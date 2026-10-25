"use client";

import React from "react";
import CountUp from "react-countup";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { LucideIcon } from "lucide-react";

interface KPICardProps {
  title: string;
  value: number;
  icon: LucideIcon;
  trend?: {
    value: number;
    isPositive: boolean;
  };
  color: "purple" | "teal" | "blue" | "orange" | "emerald" | "rose";
  prefix?: string;
  suffix?: string;
  loading?: boolean;
}

const colorMap = {
  purple: {
    bg: "bg-purple-50",
    icon: "bg-gradient-to-br from-purple-500 to-purple-700 text-white",
    accent: "text-purple-600",
    ring: "ring-purple-200",
  },
  teal: {
    bg: "bg-teal-50",
    icon: "bg-gradient-to-br from-teal-500 to-teal-700 text-white",
    accent: "text-teal-600",
    ring: "ring-teal-200",
  },
  blue: {
    bg: "bg-blue-50",
    icon: "bg-gradient-to-br from-blue-500 to-blue-700 text-white",
    accent: "text-blue-600",
    ring: "ring-blue-200",
  },
  orange: {
    bg: "bg-orange-50",
    icon: "bg-gradient-to-br from-orange-500 to-orange-600 text-white",
    accent: "text-orange-600",
    ring: "ring-orange-200",
  },
  emerald: {
    bg: "bg-emerald-50",
    icon: "bg-gradient-to-br from-emerald-500 to-emerald-700 text-white",
    accent: "text-emerald-600",
    ring: "ring-emerald-200",
  },
  rose: {
    bg: "bg-rose-50",
    icon: "bg-gradient-to-br from-rose-500 to-rose-600 text-white",
    accent: "text-rose-600",
    ring: "ring-rose-200",
  },
};

export function KPICard({
  title,
  value,
  icon: Icon,
  trend,
  color,
  prefix,
  suffix,
  loading,
}: KPICardProps) {
  const colors = colorMap[color];

  if (loading) {
    return (
      <Card className="p-6 card-hover">
        <div className="flex items-start justify-between">
          <div className="space-y-3 flex-1">
            <div className="skeleton h-4 w-24" />
            <div className="skeleton h-8 w-16" />
            <div className="skeleton h-3 w-20" />
          </div>
          <div className="skeleton h-12 w-12 rounded-xl" />
        </div>
      </Card>
    );
  }

  return (
    <Card
      className={cn(
        "p-6 card-hover group cursor-default relative overflow-hidden",
        "border-0 shadow-sm hover:shadow-lg"
      )}
    >
      {/* Subtle gradient background accent */}
      <div
        className={cn(
          "absolute inset-0 opacity-[0.03] group-hover:opacity-[0.06] transition-opacity duration-300",
          colors.bg
        )}
      />

      <div className="relative flex items-start justify-between">
        <div className="space-y-2">
          <p className="text-sm font-medium text-muted-foreground tracking-wide uppercase">
            {title}
          </p>
          <div className="flex items-baseline gap-1">
            <span className="text-3xl font-bold tracking-tight text-foreground">
              {prefix}
              <CountUp end={value} duration={1.5} separator="," />
              {suffix}
            </span>
          </div>
          {trend && (
            <div className="flex items-center gap-1 text-xs font-medium">
              <span
                className={cn(
                  trend.isPositive ? "text-emerald-600" : "text-rose-600"
                )}
              >
                {trend.isPositive ? "↑" : "↓"} {Math.abs(trend.value)}%
              </span>
              <span className="text-muted-foreground">vs last month</span>
            </div>
          )}
        </div>

        <div
          className={cn(
            "flex items-center justify-center h-12 w-12 rounded-xl shadow-sm",
            "group-hover:scale-110 transition-transform duration-200",
            colors.icon
          )}
        >
          <Icon className="h-6 w-6" />
        </div>
      </div>
    </Card>
  );
}
