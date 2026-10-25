"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Icon } from "@/components/icon";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { listNotifications, markAllNotificationsRead, markNotificationRead, type AppNotification } from "@/lib/api/ats";
import { useAuth } from "@/lib/auth";
import { timeAgo } from "@/lib/format";
import { cn } from "@/lib/utils";

function linkFor(n: AppNotification, role?: string): string | null {
  if (n.related_entity_type === "application" && n.related_entity_id) {
    return role === "candidate" ? `/candidate/applications/${n.related_entity_id}` : `/hr/candidates/${n.related_entity_id}`;
  }
  if (n.related_entity_type === "performance_review") return role === "employee" ? "/employee/performance" : "/post-hiring/performance";
  return null;
}

export function NotificationsView() {
  const { me } = useAuth();
  const [items, setItems] = useState<AppNotification[] | null>(null);
  const [unreadOnly, setUnreadOnly] = useState(false);

  const load = useCallback(() => {
    listNotifications(unreadOnly).then((r) => setItems(r.items)).catch((e) => { toast.error(e.message); setItems([]); });
  }, [unreadOnly]);

  useEffect(() => { load(); }, [load]);

  const read = async (n: AppNotification) => {
    if (n.is_read) return;
    await markNotificationRead(n.id).catch(() => undefined);
    setItems((all) => all?.map((x) => (x.id === n.id ? { ...x, is_read: true } : x)) ?? null);
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <PageHeader title="Notifications" description="Stay updated on interviews, offers, reviews and other important events.">
        <Button variant="ghost" onClick={() => setUnreadOnly((u) => !u)}><Icon name="filter_list" className="text-[18px]" /> {unreadOnly ? "Show all" : "Unread only"}</Button>
        <Button variant="secondary" onClick={() => markAllNotificationsRead().then(load).catch((e) => toast.error(e.message))}><Icon name="done_all" className="text-[18px]" /> Mark all read</Button>
      </PageHeader>
      {!items ? <div className="skeleton h-48 w-full" /> : !items.length ? (
        <div className="rounded-xl bg-surface-container-lowest p-16 text-center shadow-ambient">
          <Icon name="notifications_off" className="mb-2 text-4xl text-outline" />
          <p className="font-headline font-bold text-primary">You&apos;re all caught up</p>
        </div>
      ) : (
        <ul className="overflow-hidden rounded-xl bg-surface-container-lowest shadow-ambient">
          {items.map((n) => {
            const href = linkFor(n, me?.role);
            const body = (
              <div className={cn("flex gap-4 p-5 transition-colors hover:bg-surface-container-low", !n.is_read && "bg-secondary-fixed/20")}>
                <span className={cn("mt-1 h-2 w-2 shrink-0 rounded-full", n.is_read ? "bg-transparent" : "bg-secondary")} />
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-primary">{n.title}</p>
                  <p className="text-sm text-on-surface-variant">{n.message}</p>
                  <p className="mt-1 text-xs text-outline">{timeAgo(n.created_at)}</p>
                </div>
              </div>
            );
            return <li key={n.id} onClick={() => read(n)}>{href ? <Link href={href}>{body}</Link> : body}</li>;
          })}
        </ul>
      )}
    </div>
  );
}
