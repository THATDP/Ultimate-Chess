"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import AuthBox from "@/components/AuthBox";
import { api, useMe, usePoll } from "@/lib/api";
import { VARIANTS } from "@/lib/variants";
import { TIME_PRESETS } from "@/components/PlayClient";
import { ONLINE_ENABLED, multiplayerRoomHref } from "@/lib/deployment";
import { useSettings } from "@/lib/store";

interface GB { code: string; title: string; status: string; result: string; moves: number; timeBase: number; inc: number; rated: boolean; white: { name: string; elo: number } | null; black: { name: string; elo: number } | null; creatorId: number; tournamentId: number | null }
type ListState = "loading" | "error" | "ready";
const tc = (g: GB) => (g.timeBase ? `${g.timeBase / 60000}+${g.inc / 1000}` : "∞");
const DAILY_CHAOS = `random:${Math.floor(Date.now() / 86400000)}`;

function List({ title, games, action, state, description }: { title: string; games: GB[]; action: string; state: ListState; description?: string }) {
  return (
    <div className="panel p-3">
      <h3 className="mb-2 font-bold">{title}</h3>
      {description && <p className="muted mb-2 text-xs">{description}</p>}
      {games.length === 0 && <p className="muted py-3 text-center text-sm">{state === "loading" ? "Carregando partidas…" : state === "error" ? "Lista indisponível; tente atualizar." : "Nada por aqui ainda."}</p>}
      <div className="space-y-1.5">
        {games.map((g) => (
          <Link key={g.code} href={multiplayerRoomHref(g.code)} className="flex items-center justify-between rounded-lg bg-white/5 px-3 py-2 text-sm hover:bg-white/10">
            <span>
              <b>{g.white?.name ?? "—"}</b> <span className="opacity-50">vs</span> <b>{g.black?.name ?? "—"}</b>
              <span className="muted ml-2 text-xs">{g.title} · {tc(g)}{g.rated ? " · ranqueada" : ""}{g.tournamentId ? " · torneio" : ""}</span>
            </span>
            <span className="chip">{g.status === "finished" ? g.result : g.status === "expired" ? "Expirada" : g.status === "cancelled" ? "Cancelada" : action}</span>
          </Link>
        ))}
      </div>
    </div>
  );
}

export default function Multiplayer() {
  const [settings] = useSettings();
  const { me, loading: meLoading, error: meError, refresh } = useMe();
  const router = useRouter();
  const { data, loading: gamesLoading, error: gamesError } = usePoll<{ open: GB[]; live: GB[]; finished: GB[] }>(!ONLINE_ENABLED ? null : "/api/games?view=public", 10_000);
  const { data: mine, loading: mineLoading, error: mineError } = usePoll<{ games: GB[] }>(ONLINE_ENABLED && me ? "/api/games?view=mine" : null, 15_000);
  const [variant, setVariant] = useState("standard");
  const [preset, setPreset] = useState("blitz5");
  const [colorOverride, setColorOverride] = useState<"w" | "b" | "r" | null>(null);
  const color = colorOverride ?? settings.defaultColor;
  const [pub, setPub] = useState(true);
  const [rated, setRated] = useState(false);
  const [code, setCode] = useState("");
  const [err, setErr] = useState("");
  const create = async () => {
    const t = TIME_PRESETS.find((x) => x.id === preset)!;
    const r = await api<{ code: string }>("/api/games", { variant, minutes: t.min, inc: t.inc, color, isPublic: pub, rated });
    if (r.error) setErr(r.error);
    else {
      setErr("");
      router.push(multiplayerRoomHref(r.code));
    }
  };
  if (!ONLINE_ENABLED) return (
    <div className="panel mx-auto max-w-2xl p-6 text-center">
      <h1 className="h1 mb-2">Multiplayer online</h1>
      <p className="muted mb-4">Salas sincronizadas, contas e relógios compartilhados precisam da configuração do backend Supabase. As partidas locais no mesmo dispositivo e contra a IA continuam disponíveis.</p>
      <div className="flex flex-wrap justify-center gap-2"><Link className="btn btn-primary" href="/play">Jogar contra a IA</Link><Link className="btn" href="/variants">Explorar variantes</Link></div>
    </div>
  );

  const hasPublicData = Boolean(data && Array.isArray(data.open) && Array.isArray(data.live) && Array.isArray(data.finished));
  const hasMineData = Boolean(mine && Array.isArray(mine.games));
  const publicState: ListState = hasPublicData ? "ready" : gamesError || data ? "error" : gamesLoading ? "loading" : "error";
  const mineState: ListState = hasMineData ? "ready" : mineError || mine ? "error" : mineLoading ? "loading" : "error";
  const myGames = hasMineData ? mine!.games : [];
  const continuableGames = myGames.filter((game) => game.status === "active" || game.status === "waiting");

  return (
    <div className="mx-auto max-w-6xl">
      <h1 className="h1">Multiplayer</h1>
      <p className="muted mb-4">Partidas sincronizadas pelo servidor: lances validados no backend, relógio do servidor, chat, espectadores, oferta de empate e abandono. Abra o link da sala em outro navegador ou dispositivo para jogar contra outra pessoa.</p>
      {meLoading && <p role="status" className="mb-3 muted">Verificando sessão… As salas públicas continuam disponíveis.</p>}
      {meError && <p role="status" className="mb-3 rounded-lg border border-amber-400/30 bg-amber-400/10 p-3 text-sm text-amber-200">Não foi possível atualizar a sessão: {meError} Você ainda pode consultar as salas públicas.</p>}
      {gamesError && <p role="alert" className="mb-3 rounded-lg border border-red-400/30 bg-red-400/10 p-3 text-sm text-red-200">{hasPublicData ? "Exibindo as últimas listas recebidas; a atualização falhou." : "Não foi possível carregar as salas públicas."} {gamesError}</p>}
      {data && !hasPublicData && <p role="alert" className="mb-3 text-sm text-red-300">O servidor retornou uma lista de partidas inválida; ela não será apresentada como vazia.</p>}
      {!data && gamesLoading && <p role="status" className="mb-3 muted">Carregando salas públicas…</p>}
      <div className="grid gap-4 lg:grid-cols-[360px_1fr]">
        <div className="space-y-4">
          <div className="panel p-4">
            <h3 className="mb-3 font-bold">Criar sala</h3>
            {!me ? (meLoading ? <p className="muted text-sm">Validando a sessão…</p> : <AuthBox onDone={refresh} />) : (
              <div className="space-y-3">
                <div><label className="label">Variante</label>
                  <select className="input" value={variant} onChange={(e) => setVariant(e.target.value)}>
                    <option value="standard">Xadrez clássico</option>
                    {VARIANTS.filter((v) => v.id !== "random").map((v) => <option key={v.id} value={v.id === "chess960" ? "chess960:518" : v.id}>{v.name}</option>)}
                    <option value={DAILY_CHAOS}>Caos do dia</option>
                  </select></div>
                <div><label className="label">Tempo</label>
                  <select className="input" value={preset} onChange={(e) => setPreset(e.target.value)}>{TIME_PRESETS.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}</select></div>
                <div><label className="label">Minha cor</label>
                  <div className="flex gap-1.5">{[["w", "Brancas"], ["r", "Sorteio"], ["b", "Pretas"]].map(([c, l]) => <button key={c} className={`btn flex-1 ${color === c ? "btn-primary" : ""}`} onClick={() => setColorOverride(c as "w" | "b" | "r")}>{l}</button>)}</div></div>
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={pub} onChange={(e) => setPub(e.target.checked)} /> Sala pública (aparece na lista)</label>
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={rated} onChange={(e) => setRated(e.target.checked)} disabled={me.guest} /> Ranqueada (ELO){me.guest && " — indisponível para convidados"}</label>
                {err && <p role="alert" className="text-sm text-red-400">{err}</p>}
                <button className="btn btn-primary w-full" onClick={create}>Criar e convidar</button>
              </div>
            )}
          </div>
          <div className="panel p-4">
            <h3 className="mb-2 font-bold">Entrar com código</h3>
            <div className="flex gap-2"><input className="input uppercase" placeholder="Código da sala" value={code} maxLength={32} autoCapitalize="characters" onChange={(e) => setCode(e.target.value.toUpperCase())} /><button className="btn btn-primary" onClick={() => code && router.push(multiplayerRoomHref(code))}>Ir</button></div>
          </div>
        </div>
        <div className="grid gap-4 xl:grid-cols-2">
          <List title="🟢 Salas abertas" games={hasPublicData ? data!.open : []} action="Entrar" state={publicState} />
          <List title="⚔️ Ao vivo (assista!)" games={hasPublicData ? data!.live : []} action="Assistir" state={publicState} />
          {me && <List title="▶ Continuar partidas online" games={continuableGames} action="Continuar" state={mineState} description="Cada sala é recarregada do servidor ao abrir; nenhuma posição multiplayer antiga do navegador é restaurada." />}
          {me ? <List title="🎮 Minhas partidas" games={myGames} action="Abrir" state={mineState} /> : (
            <div className="panel p-3"><h3 className="mb-2 font-bold">🎮 Minhas partidas</h3><p className="muted py-3 text-center text-sm">{meLoading ? "Verificando sessão…" : "Entre para consultar suas partidas."}</p></div>
          )}
          <List title="📼 Últimas finalizadas (replay)" games={hasPublicData ? data!.finished : []} action="Replay" state={publicState} />
        </div>
      </div>
    </div>
  );
}
