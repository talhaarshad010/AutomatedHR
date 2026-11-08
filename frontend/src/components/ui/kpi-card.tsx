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
  primary: "from-indigo-500 to-violet-600",
  secondary: "from-sky-500 to-indigo-500",
  purple: "from-violet-500 to-fuchsia-500",
  blue: "from-sky-500 to-blue-600",
  teal: "from-teal-500 to-cyan-500",
  emerald: "from-emerald-500 to-teal-500",
  orange: "from-amber-500 to-orange-500",
  rose: "from-rose-500 to-pink-500",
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
        "relative overflow-hidden rounded-xl bg-surface-container-lowest p-6 shadow-ambient",
      )}
    >
      <span className={cn("absolute inset-x-0 top-0 h-1 bg-gradient-to-r", accentMap[color])} />
      <div className="flex items-start justify-between gap-3">
        <p className="meta-label mb-1">{title}</p>
        {Icon && (
          <span className={cn("flex h-9 w-9 items-center justify-center rounded-lg bg-gradient-to-br text-white", accentMap[color])}>
            <Icon className="h-4 w-4" />
          </span>
        )}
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
