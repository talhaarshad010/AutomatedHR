"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Icon } from "@/components/icon";
import { listNotifications, undoChange } from "@/lib/api/ats";
import { ROLE_LABEL, isStaff, useAuth } from "@/lib/auth";
import { cn } from "@/lib/utils";
import { navForRole, type NavItem } from "./nav";

function isActive(pathname: string, item: NavItem) {
  if (item.prefix === false) return pathname === item.href;
  return pathname === item.href || pathname.startsWith(item.href + "/");
}

function initials(name: string) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase()).join("") || "?";
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const { me, signOut } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [unread, setUnread] = useState(0);

  useEffect(() => {
    if (!me) return;
    const tick = () => listNotifications(true).then((r) => setUnread(r.unread)).catch(() => undefined);
    tick();
    const t = setInterval(tick, 60000);
    return () => clearInterval(t);
  }, [me, pathname]);

  // Offer Undo after any change the server recorded (staff only)
  useEffect(() => {
    if (!isStaff(me?.role)) return;
    const onUndoable = (event: Event) => {
      const { id, label } = (event as CustomEvent<{ id: string; label?: string }>).detail;
      toast(label || "Change saved", {
        duration: 10000,
        action: {
          label: "Undo",
          onClick: () =>
            undoChange(id)
              .then(() => {
                toast.success("Change undone");
                setTimeout(() => window.location.reload(), 600);
              })
              .catch((err: Error) => toast.error(err.message)),
        },
      });
    };
    window.addEventListener("recruito:undoable", onUndoable);
    return () => window.removeEventListener("recruito:undoable", onUndoable);
  }, [me?.role]);

  if (!me) return null;
  const sections = navForRole(me.role);
  const name = me.full_name || me.email;
  const staff = isStaff(me.role);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const q = query.trim();
    if (!q) return;
    router.push(staff ? `/hr/candidates?q=${encodeURIComponent(q)}` : `/candidate/jobs?q=${encodeURIComponent(q)}`);
  };

  const logout = async () => {
    await signOut();
    router.replace("/login");
  };

  const sidebar = (
    <aside className="flex h-full w-64 flex-col bg-sidebar-gradient p-4 font-headline text-sm font-medium tracking-wide text-indigo-100">
      <Link href={staff ? "/hr" : me.role === "candidate" ? "/candidate" : "/employee"} className="mb-8 flex items-center gap-2 px-2 text-xl font-bold tracking-tighter text-white">
        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-cta-gradient">
          <Icon name="psychology" filled className="text-[18px] text-white" />
        </span>
        RECRUITO
      </Link>

      <nav className="flex-1 space-y-6 overflow-y-auto pr-1 [scrollbar-color:rgba(255,255,255,0.25)_transparent]">
        {sections.map((section, i) => (
          <div key={i} className="space-y-1">
            {section.title && <p className="px-4 pb-1 pt-2 text-[11px] font-bold uppercase tracking-[0.08em] text-indigo-300">{section.title}</p>}
            {section.items.map((item) => {
              const active = isActive(pathname, item);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setOpen(false)}
                  className={cn(
                    "flex items-center gap-3 rounded-lg px-4 py-2.5 transition-all duration-200 hover:translate-x-1",
                    active
                      ? "bg-white/15 text-white shadow-sm ring-1 ring-white/10"
                      : "text-indigo-200 hover:bg-white/10 hover:text-white",
                  )}
                >
                  <Icon name={item.icon} filled={active} className="text-[20px]" />
                  {item.label}
                </Link>
              );
            })}
          </div>
        ))}
      </nav>

      <div className="mt-4 space-y-1">
        <button
          onClick={logout}
          className="flex w-full items-center gap-3 rounded-lg px-4 py-2.5 text-indigo-200 transition hover:bg-white/10 hover:text-white"
        >
          <Icon name="logout" className="text-[20px]" /> Logout
        </button>
      </div>
    </aside>
  );

  return (
    <div className="min-h-screen bg-surface">
      <div className="fixed inset-y-0 left-0 z-50 hidden lg:block">{sidebar}</div>

      {open && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <button aria-label="Close menu" className="absolute inset-0 bg-primary/40" onClick={() => setOpen(false)} />
          <div className="relative h-full w-64 animate-slide-in-right">{sidebar}</div>
        </div>
      )}

      <div className="lg:ml-64">
        <header className="sticky top-0 z-40 flex h-16 items-center justify-between gap-4 bg-white/80 px-4 shadow-sm shadow-indigo-100 backdrop-blur-md sm:px-8">
          <div className="flex flex-1 items-center gap-3">
            <button className="rounded-full p-2 text-on-surface-variant hover:bg-surface-container-high lg:hidden" onClick={() => setOpen(true)} aria-label="Open menu">
              <Icon name="menu" />
            </button>
            <form onSubmit={handleSearch} className="relative hidden w-full max-w-md sm:block">
              <Icon name="search" className="absolute left-3 top-1/2 -translate-y-1/2 text-[18px] text-outline" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={staff ? "Search candidates or jobs…" : "Search jobs…"}
                className="w-full rounded-full bg-surface-container-low py-2 pl-10 pr-4 text-sm outline-none focus:ring-2 focus:ring-secondary/40"
              />
            </form>
          </div>
          <div className="flex items-center gap-3 sm:gap-6">
            {staff && (
              <Link href="/admin/settings" className="rounded-full p-2 text-on-surface-variant transition hover:bg-surface-container-high" aria-label="Settings">
                <Icon name="settings" />
              </Link>
            )}
            <Link
              href={staff ? "/post-hiring/notifications" : me.role === "employee" ? "/employee/notifications" : "/candidate/notifications"}
              className="relative rounded-full p-2 text-on-surface-variant transition hover:bg-surface-container-high"
              aria-label={`Notifications${unread ? ` (${unread} unread)` : ""}`}
            >
              <Icon name="notifications" />
              {unread > 0 && <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-error" />}
            </Link>
            <div className="flex items-center gap-3 sm:border-l sm:border-outline-variant/30 sm:pl-6">
              <div className="hidden text-right sm:block">
                <p className="font-headline text-sm font-bold text-primary">{name}</p>
                <p className="text-[10px] font-semibold uppercase tracking-widest text-on-surface-variant">{ROLE_LABEL[me.role]}</p>
              </div>
              <span className="flex h-10 w-10 items-center justify-center rounded-full bg-cta-gradient font-headline text-sm font-bold text-white">
                {initials(name)}
              </span>
            </div>
          </div>
        </header>
        <main className="mx-auto max-w-[1440px] px-4 py-6 sm:px-8 sm:py-10">{children}</main>
      </div>
    </div>
  );
}
