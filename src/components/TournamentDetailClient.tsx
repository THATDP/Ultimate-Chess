"use client";
import { useState } from "react";
import Link from "next/link";
import { api, usePoll } from "@/lib/api";
import { IS_GITHUB_PAGES, multiplayerRoomHref } from "@/lib/deployment";

interface D {
  tournament: { id: number; name: string; format: string; title: string; status: string; round: number; maxRounds: number; creatorId: number; winner: string | null; timeBase: number; inc: number };
  players: { id: number; name: string; elo: number; score: number; eliminated: boolean }[];
  matches: { id: number; round: number; white: string; black: string | null; whiteId: number; blackId: number | null; gameCode: string | null; result: string }[];
  meId: number | null;
}

export default function TournamentDetailClient({ initialId }: { initialId: string }) {
  const [id] = useState(() => {
    if (typeof window === "undefined") return initialId;
    const requestedId = new URLSearchParams(window.location.search).get("id");
    return requestedId && /^\d+$/.test(requestedId) ? requestedId : initialId;
  });
  const { data, reload } = usePoll<D>(IS_GITHUB_PAGES ? null : `/api/tournaments/${id}`, 3000);
  const [err, setErr] = useState("");
  if (IS_GITHUB_PAGES) return (
    <div className="panel mx-auto max-w-2xl p-6 text-center">
      <h1 className="h1 mb-2">Torneios online</h1>
      <p className="muted mb-4">Torneios, classificação e partidas sincronizadas precisam de um servidor Node.js com PostgreSQL. Eles não podem ser executados pelo GitHub Pages.</p>
      <div className="flex flex-wrap justify-center gap-2"><Link className="btn btn-primary" href="/play">Jogar contra a IA</Link><Link className="btn" href="/tournaments">Voltar aos torneios</Link></div>
    </div>
  );
  if (!data) return <p className="p-6">Carregando…</p>;
  if (data.error) return <div className="panel p-6">{data.error} <Link href="/tournaments" className="underline">Voltar</Link></div>;
  const t = data.tournament;
  const joined = data.players.some((p) => p.id === data.meId);
  const act = async (action: string) => {
    const r = await api(`/api/tournaments/${id}`, { action });
    setErr(r.error || "");
    void reload();
  };
  const rounds = [...new Set(data.matches.map((m) => m.round))];
  return (
    <div className="mx-auto max-w-5xl">
      <Link href="/tournaments" className="btn mb-3">← Torneios</Link>
      <h1 className="h1">{t.name}</h1>
      <p className="muted mb-3">{t.format === "elim" ? "Eliminatório (Armageddon no empate)" : "Suíço"} · {t.title} · {t.timeBase / 60000}+{t.inc / 1000} · {t.status === "open" ? "Inscrições abertas" : t.status === "running" ? `Rodada ${t.round}/${t.maxRounds || "?"}` : `Campeão: ${t.winner ?? "—"} 🏆`}</p>
      <div className="mb-4 flex flex-wrap gap-2">
        {t.status === "open" && (joined ? <button className="btn" onClick={() => act("leave")}>Sair do torneio</button> : <button className="btn btn-primary" onClick={() => act("join")}>Inscrever-se</button>)}
        {t.status === "open" && data.meId === t.creatorId && <button className="btn btn-primary" onClick={() => act("start")}>▶ Iniciar torneio</button>}
      </div>
      {err && <p className="mb-2 text-sm text-red-400">{err}</p>}
      {data.meId === null && <p className="mb-3 text-sm text-amber-300">Entre pela página Multiplayer para se inscrever.</p>}
      <div className="grid gap-4 md:grid-cols-[320px_1fr]">
        <div className="panel p-3">
          <h3 className="mb-2 font-bold">Classificação</h3>
          {data.players.map((p, i) => (
            <div key={p.id} className={`flex justify-between py-1 text-sm ${p.eliminated ? "line-through opacity-50" : ""}`}><span>{i + 1}. {p.name} <span className="muted">({p.elo})</span></span><b>{p.score}</b></div>
          ))}
        </div>
        <div className="space-y-3">
          {rounds.length === 0 && <p className="panel muted p-6 text-center">Os confrontos aparecerão quando o torneio começar.</p>}
          {rounds.map((r) => (
            <div key={r} className="panel p-3">
              <h3 className="mb-2 font-bold">Rodada {r}</h3>
              {data.matches.filter((m) => m.round === r).map((m) => (
                <div key={m.id} className="flex items-center justify-between rounded-lg bg-white/5 px-3 py-2 text-sm [&:not(:last-child)]:mb-1.5">
                  <span><b>{m.white}</b> <span className="opacity-50">vs</span> <b>{m.black ?? "(bye)"}</b></span>
                  {m.gameCode ? <Link href={multiplayerRoomHref(m.gameCode)} className="chip chip-on">{m.result === "*" ? (m.whiteId === data.meId || m.blackId === data.meId ? "▶ Jogar" : "Assistir") : `${m.result} · replay`}</Link> : <span className="chip">{m.result === "1-0" ? "avança" : m.result}</span>}
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
