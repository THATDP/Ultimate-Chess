"use client";

import Link from "next/link";
import { useState } from "react";
import { api, usePoll } from "@/lib/api";

interface NotificationItem {
  id: number;
  kind: string;
  title: string;
  body: string;
  href: string;
  createdAt: number;
  readAt: number | null;
}
interface NotificationResponse { notifications: NotificationItem[]; unread: number }

function safeHref(value: string) {
  return value.startsWith("/") && !value.startsWith("//") ? value : "/profile";
}

export default function NotificationBell({ playerId }: { playerId: number | null }) {
  const { data, error, reload } = usePoll<NotificationResponse>(playerId ? "/api/notifications" : null, 30_000);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!playerId) return null;

  const markRead = async (id: number) => {
    setBusy(true);
    const response = await api("/api/notifications", { action: "read", id });
    setBusy(false);
    if (!response.error) void reload();
  };
  const markAllRead = async () => {
    setBusy(true);
    const response = await api("/api/notifications", { action: "read-all" });
    setBusy(false);
    if (!response.error) void reload();
  };
  const unread = Math.max(0, Number(data?.unread) || 0);
  const notifications = Array.isArray(data?.notifications) ? data.notifications : [];

  return (
    <div className="relative">
      <button
        type="button"
        className="btn relative"
        aria-label={unread ? `Notificações: ${unread} não lida(s)` : "Notificações"}
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => setOpen((value) => !value)}
      >
        <span aria-hidden="true">🔔</span>
        {unread > 0 && <span className="absolute -right-1 -top-1 grid h-5 min-w-5 place-items-center rounded-full bg-red-500 px-1 text-[10px] font-bold text-white">{unread > 99 ? "99+" : unread}</span>}
      </button>
      {open && (
        <section role="dialog" aria-label="Notificações" className="absolute right-0 top-full z-50 mt-2 max-h-[70vh] w-[min(360px,calc(100vw-1.5rem))] overflow-y-auto rounded-2xl border border-[var(--border)] bg-[var(--panel)] p-3 shadow-2xl">
          <div className="mb-2 flex items-center justify-between gap-2">
            <div>
              <h2 className="font-bold">Notificações</h2>
              <p className="muted text-xs">Salvas na sua conta e atualizadas em tempo real.</p>
            </div>
            {unread > 0 && <button type="button" className="btn !px-2 !py-1 text-xs" disabled={busy} onClick={() => void markAllRead()}>Marcar todas lidas</button>}
          </div>
          {error && <p role="status" className="mb-2 text-xs text-amber-300">A atualização falhou. Exibindo os últimos dados recebidos.</p>}
          {!data && <p role="status" className="muted py-4 text-center text-sm">Carregando…</p>}
          {data && notifications.length === 0 && <p className="muted py-4 text-center text-sm">Você não tem notificações.</p>}
          <div className="space-y-1.5">
            {notifications.map((item) => (
              <Link
                key={item.id}
                href={safeHref(item.href)}
                onClick={() => {
                  setOpen(false);
                  if (!item.readAt) void markRead(item.id);
                }}
                className={`block rounded-xl border p-3 transition hover:bg-white/10 ${item.readAt ? "border-transparent opacity-75" : "border-[var(--accent)]/35 bg-[var(--accent)]/5"}`}
              >
                <div className="flex items-start gap-2">
                  {!item.readAt && <span aria-hidden="true" className="mt-1 h-2 w-2 shrink-0 rounded-full bg-[var(--accent)]" />}
                  <span className="min-w-0">
                    <b className="block text-sm">{item.title}</b>
                    <span className="muted block text-xs">{item.body}</span>
                    <span className="muted mt-1 block text-[10px]">{new Date(item.createdAt).toLocaleString("pt-BR")}</span>
                  </span>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
