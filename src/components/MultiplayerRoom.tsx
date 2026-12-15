"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import AuthBox from "@/components/AuthBox";
import GamePanel from "@/components/GamePanel";
import { Clock } from "@/components/PlayClient";
import { api, useMe } from "@/lib/api";
import { makeGame } from "@/lib/game";
import { variantTitle } from "@/lib/variants";
import { writeLocal } from "@/lib/store";
import { ONLINE_ENABLED, multiplayerRoomHref, tournamentDetailHref, withPublicBasePath } from "@/lib/deployment";

interface P { id: number; name: string; elo: number }
interface View {
  code: string; variant: string; fen: string; startFen: string; moves: { san: string; from?: string; to: string; promo?: string; drop?: string }[]; status: string; result: string; reason: string;
  white: P | null; black: P | null; me: "w" | "b" | null; whiteMs: number; blackMs: number; timeBase: number; inc: number; drawOffer: string | null; rated: boolean; spectators: number; chat: { id: number; name: string; text: string }[]; tournamentId: number | null; error?: string;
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
  const viewRef = useRef<View | null>(null);
  const clockSyncAt = useRef(0);
  const syncView = useCallback((next: View) => {
    viewRef.current = next;
    clockSyncAt.current = Date.now();
    setView(next);
  }, []);
  const readClock = useCallback((color: "w" | "b") => {
    const current = viewRef.current;
    if (!current) return 0;
    const turn = current.fen.split(" ")[1];
    const running = current.status === "active" && current.timeBase > 0 && current.moves.length >= 2;
    const elapsed = running && turn === color ? Math.max(0, Date.now() - clockSyncAt.current) : 0;
    return (color === "w" ? current.whiteMs : current.blackMs) - elapsed;
  }, []);
  const clockReaders = useMemo(() => ({ w: () => readClock("w"), b: () => readClock("b") }), [readClock]);

  useEffect(() => {
    if (!ONLINE_ENABLED || !code) return;
    let stop = false;
    if (!vk.current) vk.current = Math.random().toString(36).slice(2, 12);
    const load = async () => {
      if (document.hidden) return;
      const r = await api<View>(`/api/games/${code}?v=${vk.current}`);
      if (stop) return;
      if (r.error) setErr(r.error);
      else { syncView(r as View); setErr(""); }
    };
    void load();
    const t = setInterval(load, 1000);
    return () => { stop = true; clearInterval(t); };
  }, [code, me?.id, syncView]);

  const game = useMemo(() => {
    if (!view) return null;
    try {
      const g = makeGame(view.variant, view.startFen);
      for (const m of view.moves) g.play({ from: m.from, to: m.to, promo: m.promo, drop: m.drop });
      return g;
    } catch { return null; }
  }, [view?.moves.length, view?.startFen, view?.variant]); // eslint-disable-line react-hooks/exhaustive-deps

  const act = useCallback(async (action: string, extra: object = {}) => {
    setBusy(true);
    const r = await api("/api/games/" + code, { action, ...extra });
    setBusy(false);
    if (r.error) setErr(r.error); else setErr("");
    const v = await api<View>(`/api/games/${code}?v=${vk.current}`);
    if (!v.error) syncView(v as View);
  }, [code, syncView]);
  const onMove = useCallback((m: { from?: string; to: string; promo?: string; drop?: string }) => {
    void act("move", m);
  }, [act]);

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
  const canMove = view.status === "active" && view.me === turn && !busy;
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
            <button className="btn btn-danger mt-4" onClick={async () => { await act("cancel"); router.push("/multiplayer"); }}>Cancelar sala</button>
          </>
        ) : (
          <><p className="mb-3">{(view.white ?? view.black)?.name} está esperando por você.</p><button className="btn btn-primary !px-8 !py-3" onClick={() => act("join")}>Entrar na partida</button></>
        )}
        {err && <p className="mt-3 text-sm text-red-400">{err}</p>}
      </div>
    );
  }

  const finished = view.status === "finished";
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
        version={view.moves.length}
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
                        <><button className="btn btn-primary" onClick={() => act("draw")}>✔ Aceitar empate</button><button className="btn" onClick={() => act("decline")}>✖ Recusar</button></>
                      ) : <button className="btn" disabled={view.drawOffer === view.me} onClick={() => act("draw")}>{view.drawOffer === view.me ? "Empate oferecido…" : "🤝 Oferecer empate"}</button>}
                      <button className="btn btn-danger" onClick={() => window.confirm("Abandonar a partida?") && act("resign")}>🏳 Abandonar</button>
                      {view.moves.length < 2 && <button className="btn col-span-2" onClick={() => act("abort")}>Abortar</button>}
                    </div>
                  )}
                </>
              )}
              {err && <p className="mt-2 text-xs text-red-400">{err}</p>}
            </div>
            <div className="panel flex h-56 flex-col p-3">
              <p className="label">Chat da partida</p>
              <div className="flex-1 space-y-1 overflow-y-auto text-sm">{view.chat.map((m) => <p key={m.id}><b className="text-[var(--accent)]">{m.name}:</b> {m.text}</p>)}{!view.chat.length && <p className="muted">Sem mensagens.</p>}</div>
              {me ? <form className="mt-2 flex gap-1" onSubmit={async (e) => { e.preventDefault(); if (chat.trim()) { const t = chat; setChat(""); await act("chat", { text: t }); } }}><input className="input" value={chat} onChange={(e) => setChat(e.target.value)} maxLength={200} placeholder="Mensagem…" /><button className="btn">Enviar</button></form> : <p className="muted mt-2 text-xs">Entre para conversar.</p>}
            </div>
          </>
        }
      />
    </div>
  );
}
