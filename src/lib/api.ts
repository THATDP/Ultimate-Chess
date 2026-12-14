"use client";
import { useCallback, useEffect, useState } from "react";
import { ONLINE_ENABLED, PAGES_BACKEND_MESSAGE, SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from "@/lib/deployment";
import { supabase } from "@/lib/supabase-browser";

export interface Me { id: number; name: string; elo: number; wins: number; losses: number; draws: number; xp: number; guest: boolean }

function requestUrl(url: string) {
  const path = url.startsWith("/") ? url : `/${url}`;
  const functionSlug = path.split("?", 1)[0] === "/api/auth" ? "username-auth" : "ultimate-chess-api";
  return `${SUPABASE_URL}/functions/v1/${functionSlug}${path}`;
}

export async function api<T = Record<string, unknown>>(url: string, body?: unknown, method?: string): Promise<T & { error?: string }> {
  if (!ONLINE_ENABLED) return { error: PAGES_BACKEND_MESSAGE } as T & { error?: string };
  try {
    const headers: Record<string, string> = {};
    if (body !== undefined) headers["Content-Type"] = "application/json";
    headers.apikey = SUPABASE_PUBLISHABLE_KEY;
    const { data } = supabase ? await supabase.auth.getSession() : { data: { session: null } };
    if (data.session?.access_token) headers.Authorization = `Bearer ${data.session.access_token}`;

    const r = await fetch(requestUrl(url), {
      method: method || (body !== undefined ? "POST" : "GET"),
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      cache: "no-store",
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok && !j.error) return { error: `Erro ${r.status}` } as T & { error?: string };
    return j;
  } catch {
    return { error: "Sem conexão com o servidor Supabase." } as T & { error?: string };
  }
}

export function useMe() {
  const [me, setMe] = useState<Me | null>(null);
  const [loading, setLoading] = useState(ONLINE_ENABLED);
  const refresh = useCallback(async () => {
    if (!ONLINE_ENABLED) {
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

function realtimeTables(url: string): string[] {
  if (url.startsWith("/api/games")) return ["games", "chat"];
  if (url.startsWith("/api/social")) return ["friends", "chat", "games"];
  if (url.startsWith("/api/creations")) return ["creations"];
  if (url.startsWith("/api/tournaments")) return ["tournaments", "tournament_players", "tournament_matches", "games"];
  return [];
}

export function usePoll<T>(url: string | null, ms: number) {
  const [data, setData] = useState<(T & { error?: string }) | null>(null);
  const load = useCallback(async () => {
    if (!url || !ONLINE_ENABLED) return;
    const r = await api<T>(url);
    setData(r);
  }, [url]);
  useEffect(() => {
    if (!url || !ONLINE_ENABLED) return;
    let stop = false;
    const tick = async () => {
      if (stop) return;
      await load();
    };
    void tick();
    const t = setInterval(tick, ms);
    const tables = realtimeTables(url);
    const channel = supabase && tables.length
      ? tables.reduce(
          (current, table) => current.on("postgres_changes", { event: "*", schema: "public", table }, () => { void tick(); }),
          supabase.channel(`api-watch:${encodeURIComponent(url)}`),
        )
      : null;
    channel?.subscribe();
    return () => {
      stop = true;
      clearInterval(t);
      if (channel && supabase) void supabase.removeChannel(channel);
    };
  }, [url, ms, load]);
  return { data, reload: load };
}
