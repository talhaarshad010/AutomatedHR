import { cn } from "@/lib/utils";

/** Material Symbols Outlined glyph (the icon set used by the UI mockups). */
export function Icon({ name, filled, className }: { name: string; filled?: boolean; className?: string }) {
  return (
    <span aria-hidden className={cn("material-symbols-outlined", filled && "filled", className)}>
      {name}
    </span>
  );
}
