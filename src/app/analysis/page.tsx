"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Chess } from "chess.js";
import Board2D from "@/components/Board2D";
import { ClassicGame, loadPgnGame } from "@/lib/game";
import { BASE_ENGINES, classify, fmtScore, getEngine, lineCp, moveAccuracy, pvToSan, winPct, uciToSan, type InfoLine, type EngineDef } from "@/lib/engines";
import { readLocal, useCustomEngines, useSettings, writeLocal } from "@/lib/store";

interface Ev { cp: number; best?: string; pv?: string[]; depth: number }
const SAMPLE = `[Event "Exemplo"]\n[White "A"]\n[Black "B"]\n\n1. e4 e5 2. Nf3 Nc6 3. Bc4 Nf6 4. Ng5 d5 5. exd5 Nxd5 6. Nxf7 Kxf7 7. Qf3+ Ke8 8. Nc3 Ncb4 9. a3 Nxc3 10. dxc3 Nc6 11. Qe4 Qf6 12. Bf7+ Qxf7 *`;
const COLORS: Record<string, string> = { melhor: "#22c55e", bom: "#84cc16", "imprecisão": "#eab308", erro: "#f97316", blunder: "#ef4444" };

export default function Analysis() {
  const [s] = useSettings();
  const [customEng] = useCustomEngines();
  const engines: EngineDef[] = [...BASE_ENGINES.filter((e) => e.kind === "uci"), ...customEng.map((e) => ({ id: e.id, name: e.name, kind: "uci" as const, url: e.url, desc: "" }))];
  const [text, setText] = useState(SAMPLE);
  const [game, setGame] = useState<ClassicGame | null>(null);
  const [idx, setIdx] = useState(0);
  const [evals, setEvals] = useState<(Ev | null)[]>([]);
  const [depth, setDepth] = useState(12);
  const [mpv, setMpv] = useState(3);
  const [engId, setEngId] = useState("sf-lite");
  const [live, setLive] = useState<InfoLine[]>([]);
  const [busy, setBusy] = useState("");
  const [prog, setProg] = useState(0);
  const [err, setErr] = useState("");
  const stopRef = useRef(false);
  const pendingLive = useRef<InfoLine[]>([]);
  const liveTimer = useRef<number | null>(null);
  const clearLive = useCallback(() => {
    if (liveTimer.current !== null) window.clearTimeout(liveTimer.current);
    liveTimer.current = null;
    pendingLive.current = [];
    setLive([]);
  }, []);
  const publishLive = useCallback((info: InfoLine[]) => {
    pendingLive.current = info;
    if (liveTimer.current !== null) return;
    liveTimer.current = window.setTimeout(() => {
      liveTimer.current = null;
      setLive(pendingLive.current);
    }, 100);
  }, []);
  const flushLive = useCallback(() => {
    if (liveTimer.current !== null) window.clearTimeout(liveTimer.current);
    liveTimer.current = null;
    setLive(pendingLive.current);
  }, []);

  useEffect(() => () => {
    if (liveTimer.current !== null) window.clearTimeout(liveTimer.current);
  }, []);

  const load = useCallback((t: string) => {
    try {
      const x = t.trim();
      const g = /^[rnbqkpRNBQKP1-8/]+ [wb] /.test(x) ? new ClassicGame(x) : loadPgnGame(x);
      setGame(g); setIdx(0); setEvals([]); clearLive(); setErr("");
    } catch (e) {
      setErr("Não foi possível ler o PGN/FEN: " + (e as Error).message);
    }
  }, [clearLive]);
  useEffect(() => {
    const timer = window.setTimeout(() => {
      const imp = readLocal<string>("uc.import", "");
      if (imp) { setText(imp); load(imp); writeLocal("uc.import", ""); } else load(SAMPLE);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  const fens = useMemo(() => (game ? [game.startFen(), ...game.history().map((h) => h.fen)] : []), [game]);
  const ucis = useMemo(() => (game ? game.c.history({ verbose: true }).map((m) => m.from + m.to + (m.promotion || "")) : []), [game]);
  const sans = useMemo(() => (game ? game.history().map((h) => h.san) : []), [game]);
  const eng = () => getEngine(engines.find((e) => e.id === engId) || engines[0], "analysis");
  const turnAt = (i: number) => fens[i]?.split(" ")[1] as "w" | "b";
  const wpov = (i: number, l: InfoLine) => (turnAt(i) === "w" ? lineCp(l) : -lineCp(l));

  const analyzeAll = async () => {
    if (!game) return;
    stopRef.current = false; setBusy("game"); setErr(""); setProg(0);
    const out: (Ev | null)[] = new Array(fens.length).fill(null);
    try {
      const e = eng();
      await e.newGame();
      for (let i = 0; i < fens.length; i++) {
        if (stopRef.current) break;
        const c = new Chess(fens[i]);
        if (c.isGameOver()) out[i] = { cp: c.isCheckmate() ? (c.turn() === "w" ? -10000 : 10000) : 0, depth: 0 };
        else {
          const r = await e.go(fens[i], { depth, multipv: 1 });
          const l = r.lines[0];
          out[i] = l ? { cp: wpov(i, l), best: r.best ?? l.pv[0], pv: l.pv, depth: l.depth } : { cp: 0, depth: 0 };
        }
        setEvals([...out]); setProg(Math.round(((i + 1) / fens.length) * 100));
      }
    } catch (x) { setErr("Erro do motor: " + (x as Error).message); }
    setBusy("");
  };
  const analyzePos = async () => {
    if (!game) return;
    setBusy("pos"); setErr(""); clearLive();
    try { await eng().go(fens[idx], { depth: Math.max(depth, 14), multipv: mpv, onInfo: publishLive }); } catch (x) { setErr("Erro do motor: " + (x as Error).message); }
    finally { flushLive(); setBusy(""); }
  };

  const stats = useMemo(() => {
    const per: { cls: string; drop: number; acc: number; best: boolean; missed: boolean }[] = [];
    for (let i = 0; i < ucis.length; i++) {
      const a = evals[i], b = evals[i + 1];
      if (!a || !b) { per.push({ cls: "", drop: 0, acc: 0, best: false, missed: false }); continue; }
      const sign = turnAt(i) === "w" ? 1 : -1;
      const before = winPct(a.cp * sign), after = winPct(b.cp * sign);
      const drop = Math.max(0, before - after);
      const best = a.best === ucis[i];
      per.push({ cls: classify(drop, best), drop, acc: moveAccuracy(before, after), best, missed: !best && a.cp * sign >= 250 && drop >= 12 });
    }
    const acc = (c: "w" | "b") => { const xs = per.filter((_, i) => turnAt(i) === c && per[i].cls); return xs.length ? Math.round(xs.reduce((a, x) => a + x.acc, 0) / xs.length) : null; };
    const count = (c: "w" | "b", k: string) => per.filter((p, i) => turnAt(i) === c && p.cls === k).length;
    return { per, accW: acc("w"), accB: acc("b"), count };
  }, [evals, ucis, fens]); // eslint-disable-line react-hooks/exhaustive-deps

  const cur = evals[idx];
  const curPieces = useMemo(() => (fens[idx] ? new ClassicGame(fens[idx]).pieces() : []), [fens, idx]);
  const best = live[0]?.pv[0] ?? cur?.best;
  const wp = cur ? winPct(cur.cp) : 50;
  const graph = evals.map((e, i) => (e ? `${(i / Math.max(1, fens.length - 1)) * 600},${60 - Math.max(-600, Math.min(600, e.cp)) / 10}` : null)).filter(Boolean).join(" ");
  const lastMove: [string, string] | null = idx > 0 && ucis[idx - 1] ? [ucis[idx - 1].slice(0, 2), ucis[idx - 1].slice(2, 4)] : null;
  const playedVsBest = idx < ucis.length && evals[idx] && evals[idx + 1] ? { played: sans[idx], playedCp: evals[idx + 1]!.cp, bestSan: evals[idx]!.best ? uciToSan(fens[idx], evals[idx]!.best!) : "", bestCp: evals[idx]!.cp } : null;

  return (
    <div className="mx-auto max-w-7xl">
      <h1 className="h1">Análise Profissional</h1>
      <p className="muted mb-3">Todas as avaliações vêm do Stockfish 17.1 rodando no seu navegador (Web Worker + WebAssembly). Importe um PGN ou FEN, analise a partida inteira e navegue pelos lances.</p>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,520px)_1fr]">
        <div>
          <div className="flex gap-2">
            <div className="h-auto w-5 overflow-hidden rounded bg-neutral-800" title={`${(cur?.cp ?? 0) / 100}`}><div className="w-full bg-neutral-100 transition-all" style={{ height: `${wp}%`, marginTop: `${100 - wp}%`, minHeight: 0 }} /></div>
            <div className="flex-1"><Board2D width={8} height={8} pieces={curPieces} orientation="w" lastMove={lastMove} arrows={best ? [[best.slice(0, 2), best.slice(2, 4)]] : undefined} settings={s} /></div>
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <button className="btn" onClick={() => setIdx(0)}>⏮</button><button className="btn" onClick={() => setIdx(Math.max(0, idx - 1))}>◀</button><button className="btn" onClick={() => setIdx(Math.min(fens.length - 1, idx + 1))}>▶</button><button className="btn" onClick={() => setIdx(fens.length - 1)}>⏭</button>
            <span className="chip">{idx}/{Math.max(0, fens.length - 1)}</span>
            {cur && <span className="chip chip-on">{fmtScore(Math.abs(cur.cp) >= 9000 ? undefined : cur.cp, Math.abs(cur.cp) >= 9000 ? Math.round((10000 - Math.abs(cur.cp)) / 10) * Math.sign(cur.cp) : undefined)}</span>}
          </div>
          {playedVsBest && <div className="panel mt-2 p-2 text-sm">Lance jogado <b>{playedVsBest.played}</b> ({(playedVsBest.playedCp / 100).toFixed(2)}) × melhor <b>{playedVsBest.bestSan}</b> ({(playedVsBest.bestCp / 100).toFixed(2)}) <span className="muted">— avaliações do ponto de vista das Brancas.</span></div>}
        </div>
        <div className="space-y-3">
          <div className="panel p-3">
            <textarea className="input h-24 font-mono text-xs" value={text} onChange={(e) => setText(e.target.value)} placeholder="Cole um PGN ou um FEN…" />
            <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
              <button className="btn btn-primary" onClick={() => load(text)}>Carregar</button>
              <label className="btn cursor-pointer">📂 Importar .pgn<input type="file" accept=".pgn,.txt" className="hidden" onChange={async (e) => { const f = e.target.files?.[0]; if (f) { const t = await f.text(); setText(t); load(t); } }} /></label>
              <button className="btn" onClick={() => game && navigator.clipboard?.writeText(game.pgn())}>Copiar PGN</button>
              <button className="btn" onClick={() => { if (!game) return; const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([game.pgn()], { type: "text/plain" })); a.download = "analise.pgn"; a.click(); }}>Exportar PGN</button>
            </div>
            {err && <p className="mt-2 text-sm text-red-400">{err}</p>}
          </div>
          <div className="panel flex flex-wrap items-center gap-3 p-3 text-sm">
            <select className="input !w-56" value={engId} onChange={(e) => setEngId(e.target.value)}>{engines.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}</select>
            Prof. <input type="number" min={6} max={24} className="input !w-16" value={depth} onChange={(e) => setDepth(+e.target.value)} />
            MultiPV <input type="number" min={1} max={5} className="input !w-16" value={mpv} onChange={(e) => setMpv(Math.max(1, Math.min(5, +e.target.value)))} />
            <button className="btn btn-primary" disabled={!!busy} onClick={analyzePos}>{busy === "pos" ? "Analisando…" : "Analisar posição"}</button>
            <button className="btn btn-primary" disabled={!!busy || fens.length < 2} onClick={analyzeAll}>{busy === "game" ? `Partida… ${prog}%` : "Analisar partida inteira"}</button>
            {busy && <button className="btn" onClick={() => { stopRef.current = true; eng().stop(); }}>Parar</button>}
          </div>
          {live.length > 0 && (
            <div className="panel p-3">
              <h4 className="label">Linhas do motor (prof. {live[0].depth})</h4>
              {live.map((l) => <div key={l.multipv} className="flex gap-3 py-1 text-sm"><b className="w-14 font-mono text-[var(--accent)]">{fmtScore(l.cp !== undefined ? (turnAt(idx) === "w" ? l.cp : -l.cp) : undefined, l.mate !== undefined ? (turnAt(idx) === "w" ? l.mate : -l.mate) : undefined)}</b><span className="font-mono text-xs">{pvToSan(fens[idx], l.pv, 9).join(" ")}</span></div>)}
            </div>
          )}
          {evals.some(Boolean) && (
            <div className="panel p-3">
              <div className="mb-2 flex flex-wrap justify-between gap-2 text-sm"><b>Gráfico de avaliação</b><span>Precisão — Brancas: <b>{stats.accW ?? "—"}%</b> · Pretas: <b>{stats.accB ?? "—"}%</b></span></div>
              <svg viewBox="0 0 600 120" className="w-full cursor-pointer rounded bg-white/5" onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); setIdx(Math.round(((e.clientX - r.left) / r.width) * (fens.length - 1))); }}>
                <line x1={0} y1={60} x2={600} y2={60} stroke="#888" strokeDasharray="4" strokeWidth={0.7} />
                <polyline fill="none" stroke="var(--accent)" strokeWidth={2} points={graph} />
                <line x1={(idx / Math.max(1, fens.length - 1)) * 600} x2={(idx / Math.max(1, fens.length - 1)) * 600} y1={0} y2={120} stroke="#38bdf8" strokeWidth={1.5} />
              </svg>
              <div className="mt-2 grid grid-cols-5 gap-1 text-center text-xs">{["melhor", "bom", "imprecisão", "erro", "blunder"].map((k) => <div key={k} className="rounded p-1" style={{ background: COLORS[k] + "33", color: COLORS[k] }}><b>{stats.count("w", k)}</b>/<b>{stats.count("b", k)}</b><br />{k}</div>)}</div>
              <p className="muted mt-1 text-[11px]">Contagem: Brancas / Pretas. Classificação por perda de probabilidade de vitória (imprecisão ≥ 6%, erro ≥ 12%, blunder ≥ 22%).</p>
            </div>
          )}
          <div className="panel max-h-72 overflow-y-auto p-2">
            <div className="flex flex-wrap gap-1 text-sm">
              {sans.map((m, i) => {
                const p = stats.per[i];
                return <button key={i} onClick={() => setIdx(i + 1)} className={`rounded px-1.5 py-0.5 font-mono ${idx === i + 1 ? "ring-2 ring-[var(--accent)]" : ""}`} style={{ background: p?.cls ? COLORS[p.cls] + "33" : "rgba(255,255,255,.06)" }} title={p?.cls ? `${p.cls}${p.missed ? " · oportunidade perdida" : ""}` : ""}>{i % 2 === 0 ? `${i / 2 + 1}.` : ""}{m}{p?.missed ? "⚑" : ""}</button>;
              })}
            </div>
            {stats.per.some((p) => p.missed) && <p className="mt-2 text-xs text-amber-300">⚑ = oportunidade perdida (havia vantagem clara e o lance a desperdiçou).</p>}
          </div>
        </div>
      </div>
    </div>
  );
}
