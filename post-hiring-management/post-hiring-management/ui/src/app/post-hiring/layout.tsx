"use client";

import React from "react";
import { Sidebar } from "@/components/sidebar";
import { TopHeader } from "@/components/top-header";
import { Toaster } from "sonner";

export default function PostHiringLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-h-screen bg-gray-50/50">
      <Sidebar />

      {/* Main content area – offset by sidebar width */}
      <div className="flex-1 ml-[260px] transition-all duration-300">
        <TopHeader />

        <main className="p-6">
          {children}
        </main>
      </div>

      <Toaster
        position="top-right"
        richColors
        closeButton
        toastOptions={{
          duration: 3000,
          style: {
            fontFamily: "Inter, system-ui, sans-serif",
          },
        }}
      />
    </div>
  );
}
