"use client";
import { useCallback, useEffect, useRef, useState } from "react";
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

    const response = await fetch(requestUrl(url), {
      method: method || (body !== undefined ? "POST" : "GET"),
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    });
    const payload: unknown = await response.json().catch(() => null);
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
      return { error: response.ok ? "Resposta inválida do servidor Supabase." : `Erro ${response.status}` } as T & { error?: string };
    }
    const result = payload as Record<string, unknown>;
    if (!response.ok || typeof result.error === "string") {
      return { error: typeof result.error === "string" ? result.error : `Erro ${response.status}` } as T & { error?: string };
    }
    return result as T & { error?: string };
  } catch (error) {
    if (error instanceof DOMException && error.name === "TimeoutError") {
      return { error: "A solicitação ao servidor Supabase expirou." } as T & { error?: string };
    }
    return { error: "Sem conexão com o servidor Supabase." } as T & { error?: string };
  }
}

export function useMe() {
  const [me, setMe] = useState<Me | null>(null);
  const [loading, setLoading] = useState(ONLINE_ENABLED);
  const [error, setError] = useState<string | null>(null);
  const refresh = useCallback(async () => {
    if (!ONLINE_ENABLED) {
      setMe(null);
      setLoading(false);
      setError(PAGES_BACKEND_MESSAGE);
      return;
    }
    setLoading(true);
    const response = await api<{ me: Me | null }>("/api/auth");
    if (response.error) {
      // Keep the last known session profile visible, but report that it could not be refreshed.
      setError(response.error);
    } else {
      setMe(response.me ?? null);
      setError(null);
    }
    setLoading(false);
  }, []);
  useEffect(() => {
    const timer = window.setTimeout(() => { void refresh(); }, 0);
    return () => window.clearTimeout(timer);
  }, [refresh]);
  return { me, loading, error, refresh };
}

function realtimeTables(url: string): string[] {
  if (url.startsWith("/api/games")) return ["games", "chat"];
  if (url.startsWith("/api/social")) return ["friends", "chat", "games"];
  if (url.startsWith("/api/creations")) return ["creations"];
  if (url.startsWith("/api/notifications")) return ["notifications"];
  if (url.startsWith("/api/tournaments")) return ["tournaments", "tournament_players", "tournament_matches", "games"];
  return [];
}

export function usePoll<T>(url: string | null, ms: number) {
  const [state, setState] = useState<{ url: string | null; data: T | null; loading: boolean; error: string | null }>(() => ({
    url,
    data: null,
    loading: Boolean(url && ONLINE_ENABLED),
    error: null,
  }));
  const pollRef = useRef<(() => Promise<void>) | null>(null);
  const visibleState = state.url === url ? state : {
    url,
    data: null,
    loading: Boolean(url && ONLINE_ENABLED),
    error: null,
  };

  useEffect(() => {
    if (!url || !ONLINE_ENABLED) {
      pollRef.current = null;
      return;
    }

    let stopped = false;
    let inFlight = false;
    let refreshPending = false;
    let triggerTimer: number | null = null;
    const tick = async () => {
      if (stopped) return;
      if (document.hidden) {
        refreshPending = true;
        return;
      }
      if (inFlight) {
        refreshPending = true;
        return;
      }
      refreshPending = false;
      inFlight = true;
      try {
        const response = await api<T>(url);
        if (stopped) return;
        setState((previous) => {
          const previousData = previous.url === url ? previous.data : null;
          return response.error
            ? { url, data: previousData, loading: false, error: response.error }
            : { url, data: response as T, loading: false, error: null };
        });
      } catch {
        if (!stopped) setState((previous) => ({
          url,
          data: previous.url === url ? previous.data : null,
          loading: false,
          error: "Sem conexão com o servidor Supabase.",
        }));
      } finally {
        inFlight = false;
        if (refreshPending && !document.hidden && !stopped) {
          refreshPending = false;
          void tick();
        }
      }
    };
    const onVisibilityChange = () => {
      if (!document.hidden) void tick();
    };

    pollRef.current = tick;
    void tick();
    const interval = window.setInterval(() => { void tick(); }, ms);
    document.addEventListener("visibilitychange", onVisibilityChange);
    const scheduleRefresh = () => {
      if (triggerTimer !== null) window.clearTimeout(triggerTimer);
      triggerTimer = window.setTimeout(() => {
        triggerTimer = null;
        void tick();
      }, 75);
    };
    const tables = realtimeTables(url);
    const channel = supabase && tables.length
      ? tables.reduce(
          (current, table) => current.on("postgres_changes", { event: "*", schema: "public", table }, scheduleRefresh),
          supabase.channel(`api-watch:${encodeURIComponent(url)}`),
        )
      : null;
    channel?.subscribe();
    return () => {
      stopped = true;
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      if (triggerTimer !== null) window.clearTimeout(triggerTimer);
      if (pollRef.current === tick) pollRef.current = null;
      if (channel && supabase) void supabase.removeChannel(channel);
    };
  }, [url, ms]);

  const reload = useCallback(async () => {
    await pollRef.current?.();
  }, []);
  return { data: visibleState.data, loading: visibleState.loading, error: visibleState.error, reload };
}
