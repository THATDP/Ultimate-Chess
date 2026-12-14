"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { GLOSSARY, LESSONS, LEVELS } from "@/lib/lessons";
import { bump, useStats } from "@/lib/store";

export default function Learn() {
  const [st] = useStats();
  const [tab, setTab] = useState("path");
  const [q, setQ] = useState("");
  const [ans, setAns] = useState<number | null>(null);
  const [now, setNow] = useState(0);
  useEffect(() => {
    const initial = window.setTimeout(() => setNow(Date.now()), 0);
    const clock = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => { window.clearTimeout(initial); window.clearInterval(clock); };
  }, []);
  const done = (id: string) => !!st.lessonsDone[id];
  const unlocked = (i: number) => i === 0 || done(LESSONS[i - 1].id);
  const total = LESSONS.filter((l) => done(l.id)).length;
  const due = st.review.filter((r) => r.due <= now);
  const rv = due[0];
  const answer = (i: number) => {
    if (!rv || ans !== null) return;
    setAns(i);
    bump((s) => {
      const r = s.review.find((x) => x.q === rv.q);
      if (!r) return;
      if (i === rv.a) { r.box = Math.min(5, r.box + 1); r.due = Date.now() + [0, 1, 3, 7, 14, 30][r.box] * 86400000; s.xp += 5; }
      else { r.box = 0; r.due = Date.now() + 60000; }
    });
  };
  return (
    <div className="mx-auto max-w-5xl">
      <h1 className="h1">Escola de Xadrez</h1>
      <p className="muted mb-3">Do absoluto zero ao avançado: {LESSONS.length} lições em 9 níveis, cada uma com explicação, tabuleiro interativo, exercícios com correção automática, perguntas, dicas e progresso salvo. A próxima lição só é liberada ao concluir a anterior.</p>
      <div className="mb-4 h-2 overflow-hidden rounded bg-white/10"><div className="h-full bg-[var(--accent)]" style={{ width: `${(total / LESSONS.length) * 100}%` }} /></div>
      <div className="tabs">
        {[["path", `Currículo (${total}/${LESSONS.length})`], ["review", `Revisão (${due.length} pendentes)`], ["gloss", "Glossário"]].map(([k, l]) => <button key={k} className={`tab ${tab === k ? "tab-on" : ""}`} onClick={() => setTab(k)}>{l}</button>)}
      </div>
      {tab === "path" && LEVELS.map((lv) => {
        const ls = LESSONS.map((l, i) => ({ l, i })).filter((x) => x.l.level === lv.n);
        const d = ls.filter((x) => done(x.l.id)).length;
        return (
          <section key={lv.n} className="panel mb-3 p-4">
            <div className="mb-2 flex items-center justify-between"><h3 className="font-bold"><span className="mr-2 text-xl">{lv.icon}</span>Nível {lv.n} — {lv.title}</h3><span className="chip">{d}/{ls.length}</span></div>
            <p className="muted mb-2 text-xs">{lv.blurb}</p>
            <div className="grid gap-1.5 sm:grid-cols-2">
              {ls.map(({ l, i }) => unlocked(i) ? (
                <Link key={l.id} href={`/learn/${l.id}`} className={`flex items-center justify-between rounded-lg px-3 py-2 text-sm transition hover:bg-white/10 ${done(l.id) ? "bg-green-500/10" : "bg-white/5"}`}><span>{done(l.id) ? "✔" : "▶"} {l.title}</span>{done(l.id) && <span className="chip">{st.lessonsDone[l.id]}%</span>}</Link>
              ) : <div key={l.id} className="rounded-lg bg-white/5 px-3 py-2 text-sm opacity-40">🔒 {l.title}</div>)}
            </div>
          </section>
        );
      })}
      {tab === "review" && (
        <div className="panel p-4">
          <p className="muted mb-3 text-sm">Sistema de revisão espaçada (caixas de Leitner): perguntas que você errou nas lições voltam em intervalos crescentes. Total na fila: {st.review.length}.</p>
          {rv ? (
            <div>
              <p className="mb-3 text-lg font-semibold">{rv.q}</p>
              <div className="grid gap-2">{rv.o.map((o, i) => <button key={i} onClick={() => answer(i)} className={`btn !justify-start !py-2 ${ans !== null ? (i === rv.a ? "!bg-green-600" : i === ans ? "!bg-red-700" : "") : ""}`}>{o}</button>)}</div>
              {ans !== null && <div className="mt-3"><p className="text-sm">{rv.w}</p><button className="btn btn-primary mt-2" onClick={() => setAns(null)}>Próxima</button></div>}
            </div>
          ) : <p className="p-6 text-center">🎉 Nada para revisar agora. Erre perguntas nas lições e elas aparecerão aqui.</p>}
        </div>
      )}
      {tab === "gloss" && (
        <div className="panel p-4">
          <input className="input mb-3" placeholder="Buscar termo…" value={q} onChange={(e) => setQ(e.target.value)} />
          <dl className="grid gap-2 sm:grid-cols-2">{GLOSSARY.filter((g) => (g.t + g.d).toLowerCase().includes(q.toLowerCase())).map((g) => <div key={g.t} className="panel2 p-3"><dt className="font-bold text-[var(--accent)]">{g.t}</dt><dd className="text-sm">{g.d}</dd></div>)}</dl>
        </div>
      )}
    </div>
  );
}
