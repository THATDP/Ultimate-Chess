"use client";
import { useCallback, useEffect, useState } from "react";
import { IS_GITHUB_PAGES, PAGES_BACKEND_MESSAGE } from "@/lib/deployment";

export interface Me { id: number; name: string; elo: number; wins: number; losses: number; draws: number; xp: number; guest: boolean }

export async function api<T = Record<string, unknown>>(url: string, body?: unknown, method?: string): Promise<T & { error?: string }> {
  if (IS_GITHUB_PAGES) return { error: PAGES_BACKEND_MESSAGE } as T & { error?: string };
  try {
    const r = await fetch(url, { method: method || (body ? "POST" : "GET"), headers: body ? { "Content-Type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined, cache: "no-store" });
    const j = await r.json().catch(() => ({}));
    if (!r.ok && !j.error) return { error: `Erro ${r.status}` } as T & { error?: string };
    return j;
  } catch {
    return { error: "Sem conexão com o servidor." } as T & { error?: string };
  }
}

export function useMe() {
  const [me, setMe] = useState<Me | null>(null);
  const [loading, setLoading] = useState(!IS_GITHUB_PAGES);
  const refresh = useCallback(async () => {
    if (IS_GITHUB_PAGES) {
      setMe(null);
      setLoading(false);
      return;
    }
    const r = await api<{ me: Me | null }>("/api/auth");
    setMe(r.me ?? null);
    setLoading(false);
  }, []);
  useEffect(() => {
    const timer = window.setTimeout(() => { void refresh(); }, 0);
    return () => window.clearTimeout(timer);
  }, [refresh]);
  return { me, loading, refresh };
}

export function usePoll<T>(url: string | null, ms: number) {
  const [data, setData] = useState<(T & { error?: string }) | null>(null);
  const load = useCallback(async () => {
    if (!url || IS_GITHUB_PAGES) return;
    const r = await api<T>(url);
    setData(r);
  }, [url]);
  useEffect(() => {
    if (!url || IS_GITHUB_PAGES) return;
    let stop = false;
    const tick = async () => {
      if (stop) return;
      await load();
    };
    void tick();
    const t = setInterval(tick, ms);
    return () => {
      stop = true;
      clearInterval(t);
    };
  }, [url, ms, load]);
  return { data, reload: load };
}
