"use client";

import React from "react";
import { Bell, Search } from "lucide-react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";

export function TopHeader() {
  const now = new Date();
  const hour = now.getHours();
  const greeting =
    hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";

  return (
    <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b bg-white/80 backdrop-blur-xl px-6">
      {/* Left – Greeting */}
      <div>
        <h2 className="text-lg font-semibold text-foreground">
          {greeting}, HR Admin 👋
        </h2>
        <p className="text-xs text-muted-foreground">
          {now.toLocaleDateString("en-US", {
            weekday: "long",
            year: "numeric",
            month: "long",
            day: "numeric",
          })}
        </p>
      </div>

      {/* Right – Actions */}
      <div className="flex items-center gap-4">
        {/* Search */}
        <div className="hidden md:flex items-center gap-2 rounded-lg border bg-muted/50 px-3 py-2 text-sm text-muted-foreground hover:bg-muted transition-colors cursor-pointer w-64">
          <Search className="h-4 w-4" />
          <span>Search employees, offers...</span>
        </div>

        {/* Notifications bell */}
        <button className="relative rounded-lg p-2 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors">
          <Bell className="h-5 w-5" />
          <span className="absolute -top-0.5 -right-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-recruito-purple text-[10px] font-bold text-white">
            3
          </span>
        </button>

        {/* User avatar */}
        <Avatar className="h-9 w-9 cursor-pointer hover:ring-2 hover:ring-recruito-purple/30 transition-all">
          <AvatarFallback>HR</AvatarFallback>
        </Avatar>
      </div>
    </header>
  );
}
