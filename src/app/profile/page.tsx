"use client";
import { useMemo, useState } from "react";
import AuthBox from "@/components/AuthBox";
import GamePanel from "@/components/GamePanel";
import { useMe } from "@/lib/api";
import { supabase } from "@/lib/supabase-browser";
import { loadPgnGame } from "@/lib/game";
import { ACHIEVEMENTS, levelOf, missionsFor, useSavedGames, useStats, xpForLevel, writeLocal } from "@/lib/store";
import { variantTitle } from "@/lib/variants";
import { ONLINE_ENABLED } from "@/lib/deployment";
import { PERSONAS } from "@/lib/engines";
import Link from "next/link";

export default function Profile() {
  const { me, loading, refresh } = useMe();
  const [st] = useStats();
  const [games] = useSavedGames();
  const [sel, setSel] = useState<string | null>(null);
  const lvl = levelOf(st.xp);
  const pct = Math.round(((st.xp - xpForLevel(lvl)) / (xpForLevel(lvl + 1) - xpForLevel(lvl))) * 100);
  const missions = missionsFor(st);
  const chosen = games.find((g) => g.id === sel);
  const replay = useMemo(() => {
    if (!chosen || chosen.variant !== "standard") return null;
    try { return loadPgnGame(chosen.pgn); } catch { return null; }
  }, [chosen]);
  const cats = Object.entries(st.puzzles.byCat);
  return (
    <div className="mx-auto max-w-5xl">
      <h1 className="h1 mb-4">Perfil e estatísticas</h1>
      <div className="grid gap-4 md:grid-cols-2">
        <div className="panel p-4">
          <h3 className="mb-2 font-bold">Conta online</h3>
          {!ONLINE_ENABLED ? (
            <div><p className="muted mb-3 text-sm">Contas e estatísticas online exigem a configuração do Supabase. Seu progresso local, histórico e conquistas aparecem ao lado.</p><Link className="btn" href="/play">Jogar localmente</Link></div>
          ) : loading ? "…" : me ? (
            <div>
              <p className="text-xl font-bold">{me.name} {me.guest && <span className="chip">convidado</span>}</p>
              <p className="muted">ELO {me.elo} · {me.wins}V {me.draws}E {me.losses}D · {me.xp} XP online</p>
              <button className="btn mt-3" onClick={async () => { await supabase?.auth.signOut({ scope: "local" }); await refresh(); }}>Sair</button>
            </div>
          ) : <AuthBox onDone={refresh} />}
        </div>
        <div className="panel p-4">
          <h3 className="mb-2 font-bold">Progressão (local)</h3>
          <p className="text-2xl font-black">Nível {lvl}</p>
          <div className="my-2 h-3 overflow-hidden rounded bg-white/10"><div className="h-full bg-[var(--accent)]" style={{ width: `${Math.max(3, pct)}%` }} /></div>
          <p className="muted text-xs">{st.xp} XP — faltam {xpForLevel(lvl + 1) - st.xp} para o nível {lvl + 1}</p>
          <div className="mt-3 grid grid-cols-3 gap-2 text-center text-sm">
            <div className="panel2 p-2"><b className="text-lg">{st.games.won}</b><br />vitórias</div>
            <div className="panel2 p-2"><b className="text-lg">{st.games.drawn}</b><br />empates</div>
            <div className="panel2 p-2"><b className="text-lg">{st.games.lost}</b><br />derrotas</div>
          </div>
        </div>
        <div className="panel p-4">
          <h3 className="mb-2 font-bold">Missões de hoje</h3>
          {missions.map((m) => (
            <div key={m.id} className="mb-2 text-sm"><div className="flex justify-between"><span>{m.name}</span><span>{Math.min(m.cur, m.goal)}/{m.goal} {m.cur >= m.goal && "✔"}</span></div><div className="h-1.5 rounded bg-white/10"><div className="h-full rounded bg-green-500" style={{ width: `${Math.min(100, (m.cur / m.goal) * 100)}%` }} /></div></div>
          ))}
        </div>
        <div className="panel p-4">
          <h3 className="mb-2 font-bold">Problemas táticos</h3>
          <p className="text-sm">{st.puzzles.solved} resolvidos · {st.puzzles.failed} erros · precisão {st.puzzles.solved + st.puzzles.failed ? Math.round((st.puzzles.solved / (st.puzzles.solved + st.puzzles.failed)) * 100) : 0}%</p>
          {cats.map(([k, v]) => <div key={k} className="mt-1 flex justify-between text-xs"><span>{k}</span><span>{v.s} ✔ / {v.f} ✖</span></div>)}
          {!cats.length && <p className="muted text-xs">Sem dados — visite o Treinamento.</p>}
        </div>
      </div>
      <h3 className="mb-2 mt-6 font-bold">Conquistas ({ACHIEVEMENTS.filter((a) => a.test(st)).length}/{ACHIEVEMENTS.length})</h3>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {ACHIEVEMENTS.map((a) => { const ok = a.test(st); return <div key={a.id} className={`panel flex items-center gap-3 p-3 ${ok ? "" : "opacity-40 grayscale"}`}><span className="text-3xl">{a.icon}</span><div><b className="text-sm">{a.name}</b><p className="muted text-xs">{a.desc}</p></div></div>; })}
      </div>
      <p className="muted mt-2 text-xs">Adversários vencidos: {st.beat.map((b) => PERSONAS.find((p) => p.id === b)?.name ?? b).join(", ") || "nenhum ainda"}</p>
      <h3 className="mb-2 mt-6 font-bold">Histórico e replays (partidas locais)</h3>
      <div className="grid gap-4 lg:grid-cols-[320px_1fr]">
        <div className="panel max-h-96 space-y-1 overflow-y-auto p-2">
          {games.map((g) => <button key={g.id} onClick={() => setSel(g.id)} className={`block w-full rounded-lg px-3 py-2 text-left text-sm hover:bg-white/10 ${sel === g.id ? "bg-white/10" : ""}`}><b>{g.white}</b> vs <b>{g.black}</b><br /><span className="muted text-xs">{variantTitle(g.variant)} · {g.result} · {new Date(g.date).toLocaleDateString()}</span></button>)}
          {!games.length && <p className="muted p-4 text-center text-sm">Nenhuma partida salva ainda.</p>}
        </div>
        <div>
          {replay && <GamePanel game={replay} version={replay.history().length} orientation="w" canMove={false} onMove={() => {}} />}
          {chosen && !replay && <div className="panel p-4"><p className="muted mb-2 text-sm">Replay visual disponível para o xadrez clássico. PGN da variante:</p><textarea readOnly className="input h-40 font-mono text-xs" value={chosen.pgn} /></div>}
          {chosen && replay && <Link href="/analysis" className="btn mt-2" onClick={() => writeLocal("uc.import", chosen.pgn)}>🔬 Analisar esta partida com o Stockfish</Link>}
        </div>
      </div>
    </div>
  );
}
