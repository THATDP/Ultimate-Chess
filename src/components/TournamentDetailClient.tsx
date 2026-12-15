"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { api, usePoll } from "@/lib/api";
import { ONLINE_ENABLED, multiplayerRoomHref } from "@/lib/deployment";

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
  const { data, loading, error, reload } = usePoll<D>(!ONLINE_ENABLED ? null : `/api/tournaments/${id}`, 20_000);
  const [err, setErr] = useState("");
  const [deleting, setDeleting] = useState(false);
  const router = useRouter();
  if (!ONLINE_ENABLED) return (
    <div className="panel mx-auto max-w-2xl p-6 text-center">
      <h1 className="h1 mb-2">Torneios online</h1>
      <p className="muted mb-4">Torneios, classificação e partidas sincronizadas dependem da configuração do backend Supabase.</p>
      <div className="flex flex-wrap justify-center gap-2"><Link className="btn btn-primary" href="/play">Jogar contra a IA</Link><Link className="btn" href="/tournaments">Voltar aos torneios</Link></div>
    </div>
  );
  if (!data) return (
    <div className="panel mx-auto max-w-2xl p-6">
      <p role={error ? "alert" : "status"} className={error ? "text-red-300" : "muted"}>{error ? `Não foi possível carregar o torneio: ${error}` : loading ? "Carregando torneio…" : "Aguardando dados do torneio…"}</p>
      <Link href="/tournaments" className="mt-3 inline-block underline">Voltar aos torneios</Link>
    </div>
  );
  const hasValidData = Boolean(data.tournament && Array.isArray(data.players) && Array.isArray(data.matches));
  if (!hasValidData) return (
    <div className="panel mx-auto max-w-2xl p-6">
      <p role="alert" className="text-red-300">O servidor retornou dados inválidos para este torneio; eles não serão tratados como listas vazias.</p>
      <Link href="/tournaments" className="mt-3 inline-block underline">Voltar aos torneios</Link>
    </div>
  );
  const t = data.tournament;
  const players = data.players;
  const matches = data.matches;
  const joined = players.some((p) => p.id === data.meId);
  const act = async (action: string) => {
    const r = await api(`/api/tournaments/${id}`, { action });
    setErr(r.error || "");
    if (!r.error) void reload();
  };
  const deleteTournament = async () => {
    if (!window.confirm("Excluir este torneio aberto? As inscrições, confrontos e salas ainda não iniciadas relacionadas serão removidos. Partidas ativas nunca são apagadas.")) return;
    setDeleting(true);
    const r = await api(`/api/tournaments?id=${encodeURIComponent(id)}`, undefined, "DELETE");
    setDeleting(false);
    if (r.error) setErr(r.error);
    else router.push("/tournaments");
  };
  const rounds = [...new Set(matches.map((m) => m.round))];
  return (
    <div className="mx-auto max-w-5xl">
      <Link href="/tournaments" className="btn mb-3">← Torneios</Link>
      {error && <p role="alert" className="mb-3 rounded-lg border border-amber-400/30 bg-amber-400/10 p-3 text-sm text-amber-200">Exibindo os últimos dados recebidos; a atualização falhou: {error}</p>}
      <h1 className="h1">{t.name}</h1>
      <p className="muted mb-3">{t.format === "elim" ? "Eliminatório (Armageddon no empate)" : "Suíço"} · {t.title} · {t.timeBase / 60000}+{t.inc / 1000} · {t.status === "open" ? "Inscrições abertas" : t.status === "running" ? `Rodada ${t.round}/${t.maxRounds || "?"}` : `Campeão: ${t.winner ?? "—"} 🏆`}</p>
      <div className="mb-4 flex flex-wrap gap-2">
        {t.status === "open" && (joined ? <button className="btn" onClick={() => act("leave")}>Sair do torneio</button> : <button className="btn btn-primary" onClick={() => act("join")}>Inscrever-se</button>)}
        {t.status === "open" && data.meId === t.creatorId && <button className="btn btn-primary" onClick={() => act("start")}>▶ Iniciar torneio</button>}
        {t.status === "open" && data.meId === t.creatorId && <button className="btn btn-danger" disabled={deleting} onClick={() => void deleteTournament()}>{deleting ? "Excluindo…" : "Excluir torneio"}</button>}
      </div>
      {err && <p role="alert" className="mb-2 text-sm text-red-400">{err}</p>}
      {data.meId === null && <p className="mb-3 text-sm text-amber-300">Entre pela página Multiplayer para se inscrever.</p>}
      <div className="grid gap-4 md:grid-cols-[320px_1fr]">
        <div className="panel p-3">
          <h3 className="mb-2 font-bold">Classificação</h3>
          {players.map((p, i) => (
            <div key={p.id} className={`flex justify-between py-1 text-sm ${p.eliminated ? "line-through opacity-50" : ""}`}><span>{i + 1}. {p.name} <span className="muted">({p.elo})</span></span><b>{p.score}</b></div>
          ))}
          {players.length === 0 && <p className="muted py-2 text-sm">Nenhum participante inscrito.</p>}
        </div>
        <div className="space-y-3">
          {rounds.length === 0 && <p className="panel muted p-6 text-center">Os confrontos aparecerão quando o torneio começar.</p>}
          {rounds.map((r) => (
            <div key={r} className="panel p-3">
              <h3 className="mb-2 font-bold">Rodada {r}</h3>
              {matches.filter((m) => m.round === r).map((m) => (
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
