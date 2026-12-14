"use client";
import { Suspense, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { Chess } from "chess.js";
import PlayClient from "@/components/PlayClient";
import PuzzleRunner, { CAT_LABEL, loadPuzzles } from "@/components/PuzzleRunner";
import Board2D from "@/components/Board2D";
import { ClassicGame } from "@/lib/game";
import { bump, todayKey, useSettings, useStats } from "@/lib/store";

type Cat = keyof typeof CAT_LABEL;
const ENDINGS = [
  { n: "Rei e Dama × Rei (dê mate)", fen: "4k3/8/8/8/8/8/8/3QK3 w - - 0 1" },
  { n: "Rei e Torre × Rei (dê mate)", fen: "4k3/8/8/8/8/8/8/R3K3 w - - 0 1" },
  { n: "Rei e Peão × Rei (promova!)", fen: "4k3/8/4K3/4P3/8/8/8/8 w - - 0 1" },
  { n: "Posição de Lucena", fen: "1K1k4/1P6/8/8/8/8/r7/2R5 w - - 0 1" },
  { n: "Dois bispos × Rei (mate)", fen: "4k3/8/8/8/8/8/8/2B1KB2 w - - 0 1" },
  { n: "Torre e peão × Torre (ganhe!)", fen: "8/8/8/4k3/8/8/4PK2/r3R3 w - - 0 1" },
];

function CalcDrill() {
  const [s] = useSettings();
  const [fens, setFens] = useState<string[]>([]);
  const [i, setI] = useState(0);
  const [kind, setKind] = useState<"checks" | "captures" | "legal">("checks");
  const [val, setVal] = useState("");
  const [res, setRes] = useState<string>("");
  const [streak, setStreak] = useState(0);
  useEffect(() => { void loadPuzzles().then((d) => setFens([...d.tac, ...d.def, ...d.m2].map((p) => p.fen).sort(() => Math.random() - 0.5))); }, []);
  const fen = fens[i];
  const g = useMemo(() => (fen ? new ClassicGame(fen) : null), [fen]);
  if (!g) return <p>Carregando…</p>;
  const mv = new Chess(fen).moves({ verbose: true });
  const answer = kind === "checks" ? mv.filter((m) => m.san.includes("+") || m.san.includes("#")).length : kind === "captures" ? mv.filter((m) => m.isCapture()).length : mv.length;
  const check = () => {
    const ok = parseInt(val, 10) === answer;
    setRes(ok ? "✔ Correto!" : `✖ A resposta era ${answer}.`);
    setStreak(ok ? streak + 1 : 0);
    if (ok) bump((st) => void (st.xp += 5));
  };
  return (
    <div className="grid gap-4 md:grid-cols-[minmax(0,480px)_1fr]">
      <Board2D width={8} height={8} pieces={g.pieces()} orientation={g.turn()} settings={s} />
      <div className="panel p-4">
        <p className="muted mb-2 text-sm">Treino de cálculo/visualização: conte sem mover as peças. Sequência: <b>{streak}</b></p>
        <div className="mb-3 flex gap-2">{(["checks", "captures", "legal"] as const).map((k) => <button key={k} className={`chip ${kind === k ? "chip-on" : ""}`} onClick={() => { setKind(k); setRes(""); setVal(""); }}>{{ checks: "Xeques", captures: "Capturas", legal: "Lances legais" }[k]}</button>)}</div>
        <p className="mb-2 font-semibold">Quantos {kind === "checks" ? "lances dão xeque" : kind === "captures" ? "lances capturam uma peça" : "lances legais existem"} para {g.turn() === "w" ? "as Brancas" : "as Pretas"}?</p>
        <div className="flex gap-2"><input className="input !w-28" type="number" value={val} onChange={(e) => setVal(e.target.value)} onKeyDown={(e) => e.key === "Enter" && check()} /><button className="btn btn-primary" onClick={check}>Verificar</button><button className="btn" onClick={() => { setI((x) => (x + 1) % fens.length); setRes(""); setVal(""); }}>Outra posição</button></div>
        <p className="mt-3 text-lg">{res}</p>
      </div>
    </div>
  );
}

function Inner() {
  const sp = useSearchParams();
  const initFen = sp.get("fen");
  const [tab, setTab] = useState(initFen ? "custom" : "tactics");
  const [cat, setCat] = useState<Cat>("m1");
  const [end, setEnd] = useState(0);
  const [fenIn, setFenIn] = useState(initFen || "r1bqkb1r/pppp1ppp/2n2n2/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4");
  const [fenErr, setFenErr] = useState("");
  const [run, setRun] = useState<string | null>(initFen);
  const [persona, setPersona] = useState("mestre");
  const [st] = useStats();
  const day = todayKey();
  const seed = parseInt(day.replace(/-/g, ""), 10);
  const tabs = [["tactics", "🧩 Problemas"], ["daily", "📅 Desafio diário"], ["endings", "♔ Finais"], ["calc", "🧮 Cálculo"], ["custom", "🎯 Posição específica"], ["stats", "📈 Evolução"]];
  const log = st.puzzles.log;
  const acc = log.length ? Math.round((log.filter((l) => l.ok).length / log.length) * 100) : 0;
  const pts = log.reduce<number[]>((points, item) => [
    ...points,
    (points[points.length - 1] ?? 0) + (item.ok ? 1 : 0),
  ], []);
  return (
    <div className="mx-auto max-w-6xl">
      <h1 className="h1">Treinamento</h1>
      <p className="muted mb-3">Problemas gerados e verificados pelo Stockfish 17.1 (mates em 1, 2 e 3, melhor lance, defesa de posições difíceis, identificação de erros), finais contra o motor, cálculo e posições específicas.</p>
      <div className="tabs">{tabs.map(([k, l]) => <button key={k} className={`tab ${tab === k ? "tab-on" : ""}`} onClick={() => setTab(k)}>{l}</button>)}</div>
      {tab === "tactics" && (
        <div>
          <div className="mb-3 flex flex-wrap gap-1.5">{(Object.keys(CAT_LABEL) as Cat[]).map((c) => <button key={c} className={`chip ${cat === c ? "chip-on" : ""}`} onClick={() => setCat(c)}>{CAT_LABEL[c]}</button>)}</div>
          <PuzzleRunner key={cat} cat={cat} />
        </div>
      )}
      {tab === "daily" && (
        <div>
          <p className="mb-2">Desafio de hoje ({day}): resolva 3 posições táticas — iguais para todos os jogadores neste dia. {st.dailyDone.includes(day) && <span className="chip badge-ok">✔ concluído</span>} <span className="muted text-sm">Dias concluídos: {st.dailyDone.length}</span></p>
          <PuzzleRunner key={day} cat="tac" count={3} seed={seed} onDone={(n) => { if (n >= 2) bump((s) => { if (!s.dailyDone.includes(day)) { s.dailyDone.push(day); s.xp += 60; } }); }} />
        </div>
      )}
      {tab === "endings" && (
        <div>
          <div className="mb-3 flex flex-wrap gap-1.5">{ENDINGS.map((e, i) => <button key={i} className={`chip ${end === i ? "chip-on" : ""}`} onClick={() => setEnd(i)}>{e.n}</button>)}</div>
          <p className="muted mb-2 text-sm">Você joga de Brancas contra o Stockfish em força máxima. Objetivo: vencer a partir da posição.</p>
          <PlayClient key={end} initial={{ variant: "standard", mode: "ai", color: "w", personaId: "mestre", min: 0, startFen: ENDINGS[end].fen }} autoStart title="Final" />
        </div>
      )}
      {tab === "calc" && <CalcDrill />}
      {tab === "custom" && (
        <div>
          {!run ? (
            <div className="panel max-w-2xl p-4">
              <p className="mb-2 text-sm">Cole um FEN e jogue essa posição contra o Stockfish (ex.: defender uma posição difícil, converter vantagem, treinar um final).</p>
              <textarea className="input font-mono text-xs" rows={2} value={fenIn} onChange={(e) => setFenIn(e.target.value)} />
              <div className="mt-2 flex flex-wrap items-center gap-2"><select className="input !w-60" value={persona} onChange={(e) => setPersona(e.target.value)}><option value="mestre">Stockfish forte (mestre)</option><option value="estrategica">Estratégica ~1900</option><option value="casual">Casual ~1100</option></select><button className="btn btn-primary" onClick={() => { try { new Chess(fenIn); setFenErr(""); setRun(fenIn); } catch { setFenErr("FEN inválido."); } }}>Treinar daqui</button></div>
              {fenErr && <p className="mt-2 text-sm text-red-400">{fenErr}</p>}
              <p className="muted mt-3 text-xs">Para treinar aberturas, use o <Link href="/openings" className="underline">Treinador de Aberturas</Link>.</p>
            </div>
          ) : (
            <div><button className="btn mb-3" onClick={() => setRun(null)}>← Escolher outra posição</button><PlayClient key={run + persona} initial={{ variant: "standard", mode: "ai", color: new Chess(run).turn(), personaId: persona, min: 0, startFen: run }} autoStart title="Posição" /></div>
          )}
        </div>
      )}
      {tab === "stats" && (
        <div className="grid gap-4 md:grid-cols-2">
          <div className="panel p-4"><h3 className="font-bold">Resumo</h3><p className="mt-2 text-sm">Resolvidos: <b>{st.puzzles.solved}</b> · Erros: <b>{st.puzzles.failed}</b> · Precisão recente: <b>{acc}%</b></p>
            {Object.entries(st.puzzles.byCat).map(([k, v]) => <div key={k} className="mt-2 text-sm"><div className="flex justify-between"><span>{CAT_LABEL[k as Cat] ?? k}</span><span>{v.s}/{v.s + v.f}</span></div><div className="h-1.5 rounded bg-white/10"><div className="h-full rounded bg-green-500" style={{ width: `${(v.s / Math.max(1, v.s + v.f)) * 100}%` }} /></div></div>)}</div>
          <div className="panel p-4"><h3 className="font-bold">Evolução (resolvidos acumulados)</h3>
            {pts.length > 1 ? <svg viewBox={`0 0 ${pts.length} ${Math.max(...pts) + 1}`} preserveAspectRatio="none" className="mt-3 h-40 w-full"><polyline fill="none" stroke="var(--accent)" strokeWidth={0.6} vectorEffect="non-scaling-stroke" points={pts.map((y, x) => `${x},${Math.max(...pts) + 1 - y}`).join(" ")} style={{ strokeWidth: 3 }} /></svg> : <p className="muted mt-3 text-sm">Resolva problemas para ver o gráfico.</p>}</div>
        </div>
      )}
    </div>
  );
}

export default function Training() {
  return <Suspense fallback={<p className="p-6">Carregando…</p>}><Inner /></Suspense>;
}
