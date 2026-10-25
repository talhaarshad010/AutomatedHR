"use client";

import React from "react";
import CountUp from "react-countup";
import { cn } from "@/lib/utils";
import type { LucideIcon } from "lucide-react";

interface KPICardProps {
  title: string;
  value: number;
  icon?: LucideIcon;
  trend?: {
    value: number;
    isPositive: boolean;
  };
  /** Accent for the left rule; "primary" renders the dark hero variant from the mockups. */
  color?: "purple" | "teal" | "blue" | "orange" | "emerald" | "rose" | "primary" | "secondary";
  prefix?: string;
  suffix?: string;
  caption?: string;
  loading?: boolean;
  decimals?: number;
}

const accentMap: Record<NonNullable<KPICardProps["color"]>, string> = {
  primary: "border-primary",
  secondary: "border-secondary",
  purple: "border-secondary",
  blue: "border-secondary-container",
  teal: "border-on-tertiary-container",
  emerald: "border-success",
  orange: "border-warning",
  rose: "border-error",
};

/** Stat tile following the HR dashboard mockup: left accent rule, metadata label, oversized number. */
export function KPICard({
  title,
  value,
  icon: Icon,
  trend,
  color = "secondary",
  prefix,
  suffix,
  caption,
  loading,
  decimals = 0,
}: KPICardProps) {
  if (loading) {
    return (
      <div className="rounded-xl bg-surface-container-lowest p-6 shadow-ambient">
        <div className="skeleton h-3 w-24 mb-3" />
        <div className="skeleton h-9 w-20" />
      </div>
    );
  }

  return (
    <div
      className={cn(
        "relative overflow-hidden rounded-xl bg-surface-container-lowest p-6 shadow-ambient border-l-4",
        accentMap[color],
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <p className="meta-label mb-1">{title}</p>
        {Icon && <Icon className="h-4 w-4 text-outline" />}
      </div>
      <div className="flex items-end justify-between gap-2">
        <span className="font-headline text-4xl font-extrabold tracking-tight text-primary">
          {prefix}
          <CountUp end={value} duration={1.2} separator="," decimals={decimals} />
          {suffix}
        </span>
        {trend ? (
          <span className={cn("text-sm font-bold", trend.isPositive ? "text-secondary" : "text-error")}>
            {trend.isPositive ? "↑" : "↓"} {Math.abs(trend.value)}%
          </span>
        ) : (
          caption && <span className="text-sm font-medium text-on-surface-variant">{caption}</span>
        )}
      </div>
    </div>
  );
}
