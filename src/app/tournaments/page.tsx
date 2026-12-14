"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import AuthBox from "@/components/AuthBox";
import { api, useMe, usePoll } from "@/lib/api";
import { VARIANTS } from "@/lib/variants";
import { IS_GITHUB_PAGES, tournamentDetailHref } from "@/lib/deployment";

interface T { id: number; name: string; format: string; variant: string; timeBase: number; inc: number; status: string; players: number; round: number; maxRounds: number; winner: string | null; season: number }

export default function Tournaments() {
  const { me, refresh } = useMe();
  const router = useRouter();
  const { data } = usePoll<{ tournaments: T[]; ranking: { name: string; pts: number }[] }>(IS_GITHUB_PAGES ? null : "/api/tournaments", 4000);
  const [f, setF] = useState({ name: "", format: "elim", variant: "standard", minutes: 5, inc: 0 });
  const [err, setErr] = useState("");
  const create = async () => {
    const r = await api<{ id: number }>("/api/tournaments", f);
    if (r.error) setErr(r.error); else router.push(tournamentDetailHref(r.id));
  };
  const badge = (s: string) => (s === "open" ? "badge-ok" : s === "running" ? "badge-exp" : "");
  if (IS_GITHUB_PAGES) return (
    <div className="panel mx-auto max-w-2xl p-6 text-center">
      <h1 className="h1 mb-2">Torneios online</h1>
      <p className="muted mb-4">Torneios, ranking e partidas sincronizadas precisam de um servidor Node.js com PostgreSQL. O GitHub Pages não executa APIs nem mantém um banco de dados.</p>
      <div className="flex flex-wrap justify-center gap-2"><Link className="btn btn-primary" href="/play">Jogar contra a IA</Link><Link className="btn" href="/variants">Explorar variantes</Link></div>
    </div>
  );
  return (
    <div className="mx-auto max-w-6xl">
      <h1 className="h1">Torneios e Campeonatos</h1>
      <p className="muted mb-4 max-w-3xl">Torneios <b>eliminatórios</b> (empate decide por Armageddon: as Pretas avançam) e <b>sistema suíço</b> (⌈log₂ n⌉ rodadas, emparelhamento por pontuação sem repetição, bye automático). As partidas são multiplayer reais, com relógio e ELO. Temporada atual: 1.</p>
      <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
        <div className="space-y-2">
          {(data?.tournaments ?? []).map((t) => (
            <Link key={t.id} href={tournamentDetailHref(t.id)} className="panel flex items-center justify-between p-4 transition hover:border-[var(--accent)]">
              <div><b>{t.name}</b><p className="muted text-xs">{t.format === "elim" ? "Eliminatório" : "Suíço"} · {VARIANTS.find((v) => v.id === t.variant.split(":")[0])?.name ?? "Clássico"} · {t.timeBase / 60000}+{t.inc / 1000} · {t.players} jogador(es)</p></div>
              <div className="text-right"><span className={`chip ${badge(t.status)}`}>{t.status === "open" ? "Inscrições abertas" : t.status === "running" ? `Rodada ${t.round}/${t.maxRounds}` : `🏆 ${t.winner ?? "—"}`}</span></div>
            </Link>
          ))}
          {data && !data.tournaments.length && <p className="panel muted p-6 text-center">Nenhum torneio ainda. Crie o primeiro!</p>}
        </div>
        <div className="space-y-4">
          <div className="panel p-4">
            <h3 className="mb-2 font-bold">Criar torneio</h3>
            {!me ? <AuthBox onDone={refresh} /> : (
              <div className="space-y-2">
                <input className="input" placeholder="Nome do torneio" value={f.name} maxLength={40} onChange={(e) => setF({ ...f, name: e.target.value })} />
                <select className="input" value={f.format} onChange={(e) => setF({ ...f, format: e.target.value })}><option value="elim">Eliminatório</option><option value="swiss">Suíço</option></select>
                <select className="input" value={f.variant} onChange={(e) => setF({ ...f, variant: e.target.value })}><option value="standard">Xadrez clássico</option>{VARIANTS.filter((v) => v.id !== "random").map((v) => <option key={v.id} value={v.id === "chess960" ? "chess960:518" : v.id}>{v.name}</option>)}</select>
                <div className="flex gap-2"><input type="number" className="input" min={1} max={60} value={f.minutes} onChange={(e) => setF({ ...f, minutes: +e.target.value })} /><input type="number" className="input" min={0} max={30} value={f.inc} onChange={(e) => setF({ ...f, inc: +e.target.value })} /></div>
                <p className="muted text-xs">Minutos + incremento (s)</p>
                {err && <p className="text-sm text-red-400">{err}</p>}
                <button className="btn btn-primary w-full" onClick={create}>Criar</button>
              </div>
            )}
          </div>
          <div className="panel p-4">
            <h3 className="mb-2 font-bold">🏅 Ranking de temporada</h3>
            {(data?.ranking ?? []).map((r, i) => <div key={r.name + i} className="flex justify-between py-0.5 text-sm"><span>{i + 1}. {r.name}</span><b>{r.pts}</b></div>)}
            {data && !data.ranking.length && <p className="muted text-sm">Sem pontos ainda.</p>}
          </div>
        </div>
      </div>
    </div>
  );
}
