"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import AuthBox from "@/components/AuthBox";
import GamePanel from "@/components/GamePanel";
import { Clock } from "@/components/PlayClient";
import { api, useMe } from "@/lib/api";
import { supabase } from "@/lib/supabase-browser";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { makeGame } from "@/lib/game";
import { variantTitle } from "@/lib/variants";
import { writeLocal } from "@/lib/store";
import { ONLINE_ENABLED, multiplayerRoomHref, tournamentDetailHref, withPublicBasePath } from "@/lib/deployment";

interface P { id: number; name: string; elo: number }
interface View {
  code: string; variant: string; fen: string; startFen: string; moves: { from?: string; to: string; promo?: string; drop?: string }[]; status: string; result: string; reason: string;
  white: P | null; black: P | null; me: "w" | "b" | null; whiteMs: number; blackMs: number; timeBase: number; inc: number; drawOffer: string | null; rated: boolean; spectators: number; chat: { id: number; name: string; text: string }[]; tournamentId: number | null; revision: number; now?: number; error?: string;
}

export default function MultiplayerRoom({ initialCode }: { initialCode: string }) {
  const searchParams = useSearchParams();
  const code = (searchParams.get("code") ?? initialCode).trim().toUpperCase();
  const router = useRouter();
  const { me, loading, refresh } = useMe();
  const [view, setView] = useState<View | null>(null);
  const [err, setErr] = useState("");
  const [chat, setChat] = useState("");
  const vk = useRef("");
  const [busy, setBusy] = useState(false);
  const [pendingMove, setPendingMove] = useState<{ revision: number; move: { from?: string; to: string; promo?: string; drop?: string } } | null>(null);
  const viewRef = useRef<View | null>(null);
  const loadRef = useRef<(() => Promise<void>) | null>(null);
  const clockSyncAt = useRef(0);
  const syncView = useCallback((next: View, sampledAt = performance.now()) => {
    const current = viewRef.current;
    const nextTime = typeof next.now === "number" && Number.isFinite(next.now) ? next.now : null;
    const currentTime = typeof current?.now === "number" && Number.isFinite(current.now) ? current.now : null;
    if (current?.code === next.code && (next.revision < current.revision
        || (next.revision === current.revision && nextTime !== null && currentTime !== null && nextTime < currentTime))) return;
    viewRef.current = next;
    clockSyncAt.current = sampledAt;
    setView(next);
    setPendingMove((pending) => pending && next.revision > pending.revision ? null : pending);
  }, []);
  const readClock = useCallback((color: "w" | "b") => {
    const current = viewRef.current;
    if (!current) return 0;
    const turn = current.fen.split(/\s+/)[1];
    const running = current.status === "active" && current.timeBase > 0;
    const elapsed = running && turn === color ? Math.max(0, performance.now() - clockSyncAt.current) : 0;
    return (color === "w" ? current.whiteMs : current.blackMs) - elapsed;
  }, []);
  const clockReaders = useMemo(() => ({ w: () => readClock("w"), b: () => readClock("b") }), [readClock]);

  useEffect(() => {
    if (!ONLINE_ENABLED || !code) return;
    let stopped = false;
    let inFlight = false;
    let refreshPending = false;
    let realtimeReady = false;
    let retryDelay = 1_000;
    let retryTimer: number | null = null;
    let pollTimer: number | null = null;
    let triggerTimer: number | null = null;
    let channel: RealtimeChannel | null = null;
    if (!vk.current) vk.current = Math.random().toString(36).slice(2, 12);
    const load = async () => {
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
      const startedAt = performance.now();
      try {
        const response = await api<View>(`/api/games/${code}?v=${vk.current}`);
        if (stopped) return;
        if (response.error) setErr(response.error);
        else {
          syncView(response as View, (startedAt + performance.now()) / 2);
          setErr("");
        }
      } finally {
        inFlight = false;
        if (refreshPending && !document.hidden && !stopped) {
          refreshPending = false;
          void load();
        }
      }
    };
    loadRef.current = load;
    const schedulePoll = () => {
      if (pollTimer !== null) window.clearTimeout(pollTimer);
      if (stopped) return;
      pollTimer = window.setTimeout(() => {
        pollTimer = null;
        if (!document.hidden) void load();
        schedulePoll();
      }, realtimeReady ? 30_000 : 5_000);
    };
    const scheduleLoad = () => {
      if (triggerTimer !== null) window.clearTimeout(triggerTimer);
      triggerTimer = window.setTimeout(() => {
        triggerTimer = null;
        void load();
      }, 60);
    };
    const client = supabase;
    const connectRealtime = () => {
      if (!client || stopped || channel) return;
      const next = client.channel(`game-room:${code}`)
        .on("postgres_changes", { event: "*", schema: "public", table: "games", filter: `code=eq.${code}` }, scheduleLoad)
        .on("postgres_changes", { event: "*", schema: "public", table: "chat", filter: `scope=eq.game:${code}` }, scheduleLoad);
      channel = next;
      next.subscribe((status) => {
        if (stopped || channel !== next) return;
        if (status === "SUBSCRIBED") {
          realtimeReady = true;
          retryDelay = 1_000;
          schedulePoll();
          void load();
          return;
        }
        if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
          realtimeReady = false;
          channel = null;
          void client.removeChannel(next);
          void load();
          if (retryTimer === null) {
            const delay = retryDelay;
            retryDelay = Math.min(retryDelay * 2, 30_000);
            retryTimer = window.setTimeout(() => {
              retryTimer = null;
              connectRealtime();
            }, delay);
          }
          schedulePoll();
        }
      });
    };
    const onVisibilityChange = () => {
      if (!document.hidden) {
        void load();
        schedulePoll();
      }
    };
    void load();
    connectRealtime();
    schedulePoll();
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      stopped = true;
      if (loadRef.current === load) loadRef.current = null;
      document.removeEventListener("visibilitychange", onVisibilityChange);
      if (triggerTimer !== null) window.clearTimeout(triggerTimer);
      if (retryTimer !== null) window.clearTimeout(retryTimer);
      if (pollTimer !== null) window.clearTimeout(pollTimer);
      if (channel && client) void client.removeChannel(channel);
    };
  }, [code, me?.id, syncView]);

  useEffect(() => {
    if (!view || view.status !== "active" || view.timeBase <= 0) return;
    const turn = view.fen.trim().split(/\s+/)[1] === "b" ? "b" : "w";
    const remainingMs = readClock(turn);
    const timer = window.setTimeout(() => { void loadRef.current?.(); }, Math.max(0, remainingMs) + 50);
    return () => window.clearTimeout(timer);
  }, [view, readClock]);

  const game = useMemo(() => {
    if (!view) return null;
    try {
      const g = makeGame(view.variant, view.startFen);
      for (const move of view.moves) g.play({ from: move.from, to: move.to, promo: move.promo, drop: move.drop });
      if (pendingMove?.revision === view.revision) {
        g.play(pendingMove.move);
      }
      return g;
    } catch { return null; }
  }, [view?.moves.length, view?.revision, view?.startFen, view?.variant, pendingMove]); // eslint-disable-line react-hooks/exhaustive-deps

  const act = useCallback(async (action: string, extra: object = {}, expectedRevision?: number) => {
    setBusy(true);
    try {
      const r = await api("/api/games/" + code, {
        action,
        ...extra,
        ...(expectedRevision === undefined ? {} : { expected_revision: expectedRevision }),
      });
      if (r.error) setErr(r.error); else setErr("");
      const refresh = loadRef.current;
      if (refresh) await refresh();
      else {
        const startedAt = performance.now();
        const v = await api<View>(`/api/games/${code}?v=${vk.current}`);
        if (!v.error) syncView(v as View, (startedAt + performance.now()) / 2);
      }
      if (r.error) setErr(r.error);
      return !r.error;
    } catch {
      setErr("Sem conexão com a sala. O estado será sincronizado ao reconectar.");
      return false;
    } finally {
      setBusy(false);
    }
  }, [code, syncView]);
  const onMove = useCallback((move: { from?: string; to: string; promo?: string; drop?: string }) => {
    const snapshot = viewRef.current;
    if (!snapshot || snapshot.me === null || snapshot.status !== "active" || busy) return;
    setPendingMove({ revision: snapshot.revision, move });
    void (async () => {
      const accepted = await act("move", move, snapshot.revision);
      if (!accepted) setPendingMove((pending) => pending?.revision === snapshot.revision ? null : pending);
    })();
  }, [act, busy]);

  if (!ONLINE_ENABLED) return (
    <div className="panel mx-auto max-w-2xl p-6 text-center">
      <h1 className="h1 mb-2">Partidas online</h1>
      <p className="muted mb-4">As salas online dependem da configuração do backend Supabase. As partidas locais contra outra pessoa no mesmo dispositivo, contra a IA e as variantes continuam disponíveis.</p>
      <div className="flex flex-wrap justify-center gap-2"><Link className="btn btn-primary" href="/play">Jogar contra a IA</Link><Link className="btn" href="/variants">Explorar variantes</Link><Link className="btn" href="/">Início</Link></div>
    </div>
  );
  if (loading) return <p className="p-6">Carregando…</p>;
  if (err && !view) return <div className="panel mx-auto max-w-lg p-6 text-center"><p className="mb-3">{err}</p><Link className="btn" href="/multiplayer">← Lobby</Link></div>;
  if (!view || !game) return <p className="p-6">Conectando à partida…</p>;

  const turn = game.turn();
  const orientation = view.me === "b" ? "b" : "w";
  const bottom = orientation, top = bottom === "w" ? "b" : "w";
  const pl = (c: "w" | "b") => (c === "w" ? view.white : view.black);
  const label = (c: "w" | "b") => <>{c === "w" ? "♔" : "♚"} {pl(c)?.name ?? "aguardando…"} {pl(c) && <span className="opacity-60">({pl(c)!.elo})</span>}</>;
  const canMove = view.status === "active" && view.me === turn && !busy && !pendingMove;
  const link = typeof window !== "undefined" ? `${location.origin}${withPublicBasePath(multiplayerRoomHref(code))}` : "";

  if (view.status === "waiting") {
    const iCreated = me && (view.white?.id === me.id || view.black?.id === me.id);
    return (
      <div className="panel mx-auto max-w-xl p-6 text-center">
        <h1 className="h1 mb-1">Sala {code}</h1>
        <p className="muted mb-4">{variantTitle(view.variant)} · {view.timeBase ? `${view.timeBase / 60000}+${view.inc / 1000}` : "sem relógio"}{view.rated ? " · ranqueada" : ""}</p>
        {!me ? <><p className="mb-3">Entre para participar.</p><AuthBox onDone={refresh} /></> : iCreated ? (
          <>
            <p className="mb-2">Compartilhe este link com seu adversário:</p>
            <div className="flex gap-2"><input readOnly className="input" value={link} onFocus={(e) => e.target.select()} /><button className="btn" onClick={() => navigator.clipboard?.writeText(link)}>Copiar</button></div>
            <p className="muted mt-3 animate-pulse text-sm">Aguardando adversário… (a página atualiza sozinha)</p>
            <button className="btn btn-danger mt-4" disabled={busy} onClick={async () => {
              if (window.confirm("Cancelar esta sala e avisar que ninguém poderá entrar?")) {
                if (await act("cancel")) router.push("/multiplayer");
              }
            }}>Cancelar sala</button>
          </>
        ) : (
          <><p className="mb-3">{(view.white ?? view.black)?.name} está esperando por você.</p><button className="btn btn-primary !px-8 !py-3" disabled={busy} onClick={() => void act("join")}>Entrar na partida</button></>
        )}
        {err && <p className="mt-3 text-sm text-red-400">{err}</p>}
      </div>
    );
  }

  if (view.status === "expired" || view.status === "cancelled") return (
    <div className="panel mx-auto max-w-xl p-6 text-center">
      <h1 className="h1 mb-2">Sala {view.status === "expired" ? "expirada" : "cancelada"}</h1>
      <p className="muted mb-4">{view.reason || (view.status === "expired" ? "A sala ficou sem adversário por 10 minutos." : "O criador cancelou esta sala.")}</p>
      <Link className="btn btn-primary" href="/multiplayer">Voltar ao multiplayer</Link>
    </div>
  );

  const finished = view.status === "finished";
  const displayedPly = view.moves.length + (pendingMove?.revision === view.revision ? 1 : 0);
  return (
    <div className="mx-auto max-w-6xl">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Link href="/multiplayer" className="btn">← Lobby</Link>
        <b>Sala {code}</b>
        <span className="chip">{variantTitle(view.variant)}</span>
        <span className="chip">{view.timeBase ? `${view.timeBase / 60000}+${view.inc / 1000}` : "∞"}</span>
        {view.rated && <span className="chip chip-on">Ranqueada</span>}
        {view.tournamentId && <Link href={tournamentDetailHref(view.tournamentId)} className="chip chip-on">Torneio #{view.tournamentId}</Link>}
        <span className="chip">👁 {view.spectators} espectador(es)</span>
        {!view.me && <span className="chip badge-exp">Modo espectador</span>}
      </div>
      <GamePanel
        game={game}
        version={displayedPly}
        orientation={orientation}
        canMove={canMove}
        onMove={onMove}
        top={<Clock ms={view.timeBase ? 0 : null} active={!finished && turn === top} label={label(top)} getMs={view.timeBase ? clockReaders[top] : undefined} />}
        bottom={<Clock ms={view.timeBase ? 0 : null} active={!finished && turn === bottom} label={label(bottom)} getMs={view.timeBase ? clockReaders[bottom] : undefined} />}
        side={
          <>
            <div className="panel p-3">
              {finished ? (
                <div className="text-center">
                  <p className="text-lg font-bold">{view.result === "1/2-1/2" ? "Empate" : view.result === "1-0" ? "Brancas vencem" : view.result === "0-1" ? "Pretas vencem" : "Partida encerrada"}</p>
                  <p className="muted text-sm">{view.reason} ({view.result})</p>
                  <div className="mt-2 flex justify-center gap-2">
                    <Link href="/analysis" className="btn" onClick={() => writeLocal("uc.import", game.pgn({ White: view.white?.name ?? "?", Black: view.black?.name ?? "?" }))}>🔬 Analisar</Link>
                    <Link href="/multiplayer" className="btn btn-primary">Nova partida</Link>
                  </div>
                </div>
              ) : (
                <>
                  <p className="mb-2 text-sm">{view.me ? (canMove ? <b className="text-[var(--accent)]">Sua vez!</b> : "Aguardando o adversário…") : "Você está assistindo."}{game.inCheck() && <span className="ml-2 text-red-400">Xeque!</span>}</p>
                  {view.me && (
                    <div className="grid grid-cols-2 gap-1.5">
                      {view.drawOffer && view.drawOffer !== view.me ? (
                        <><button className="btn btn-primary" disabled={busy} onClick={() => void act("draw")}>✔ Aceitar empate</button><button className="btn" disabled={busy} onClick={() => void act("decline")}>✖ Recusar</button></>
                      ) : <button className="btn" disabled={busy || view.drawOffer === view.me} onClick={() => void act("draw")}>{view.drawOffer === view.me ? "Empate oferecido…" : "🤝 Oferecer empate"}</button>}
                      <button className="btn btn-danger" disabled={busy} onClick={() => window.confirm("Abandonar a partida? A vitória será concedida ao adversário.") && void act("resign")}>🏳 Abandonar</button>
                      {view.moves.length < 2 && !view.tournamentId && <button className="btn col-span-2" disabled={busy} onClick={() => window.confirm("Abortar esta partida? Ela será encerrada sem vencedor.") && void act("abort")}>Abortar</button>}
                    </div>
                  )}
                </>
              )}
              {err && <p className="mt-2 text-xs text-red-400">{err}</p>}
            </div>
            <div className="panel flex h-56 flex-col p-3">
              <p className="label">Chat da partida</p>
              <div className="flex-1 space-y-1 overflow-y-auto text-sm">{view.chat.map((m) => <p key={m.id}><b className="text-[var(--accent)]">{m.name}:</b> {m.text}</p>)}{!view.chat.length && <p className="muted">Sem mensagens.</p>}</div>
              {me ? <form className="mt-2 flex gap-1" onSubmit={async (e) => { e.preventDefault(); if (chat.trim()) { const t = chat; setChat(""); await act("chat", { text: t }); } }}><input className="input" value={chat} onChange={(e) => setChat(e.target.value)} maxLength={200} placeholder="Mensagem…" /><button className="btn" disabled={busy || !chat.trim()}>Enviar</button></form> : <p className="muted mt-2 text-xs">Entre para conversar.</p>}
            </div>
          </>
        }
      />
    </div>
  );
}
