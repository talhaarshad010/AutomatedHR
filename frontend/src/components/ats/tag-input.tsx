"use client";

import { useState } from "react";
import { Icon } from "@/components/icon";

/** Chip editor for skill lists ("Mandatory Competencies"). Enter or comma adds a tag. */
export function TagInput({ value, onChange, placeholder = "Add a skill and press Enter" }: {
  value: string[]; onChange: (next: string[]) => void; placeholder?: string;
}) {
  const [draft, setDraft] = useState("");

  const add = (raw: string) => {
    const items = raw.split(",").map((s) => s.trim()).filter(Boolean);
    if (!items.length) return;
    const lower = new Set(value.map((v) => v.toLowerCase()));
    onChange([...value, ...items.filter((i) => !lower.has(i.toLowerCase()))]);
    setDraft("");
  };

  return (
    <div className="flex min-h-[48px] flex-wrap items-center gap-2 rounded-lg bg-surface-container-highest/70 p-2 focus-within:ring-2 focus-within:ring-secondary/30">
      {value.map((tag) => (
        <span key={tag} className="flex items-center gap-1 rounded-md bg-primary px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide text-white">
          {tag}
          <button type="button" onClick={() => onChange(value.filter((v) => v !== tag))} aria-label={`Remove ${tag}`} className="opacity-70 hover:opacity-100">
            <Icon name="close" className="text-[14px]" />
          </button>
        </span>
      ))}
      <input
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === ",") { e.preventDefault(); add(draft); }
          if (e.key === "Backspace" && !draft && value.length) onChange(value.slice(0, -1));
        }}
        onBlur={() => add(draft)}
        placeholder={value.length ? "" : placeholder}
        className="min-w-[160px] flex-1 bg-transparent px-1 text-sm outline-none placeholder:text-outline"
      />
    </div>
  );
}
