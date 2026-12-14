"use client";
import { useRef, useState } from "react";
import { Chess } from "chess.js";
import PlayClient from "@/components/PlayClient";
import Board2D from "@/components/Board2D";
import { ClassicGame } from "@/lib/game";
import { BASE_ENGINES, PERSONAS, UciEngine, fenToV, fmtScore, getEngine, pvToSan, tick, type EngineDef, type Persona } from "@/lib/engines";
import { VGame } from "@/lib/vengine";
import { configFor } from "@/lib/variants";
import { searchBest } from "@/lib/vsearch";
import { bump, useCustomEngines, useCustomOpponents, useSettings, useStats } from "@/lib/store";

const AVATARS = ["🐣", "☕", "🧭", "🔥", "🛡️", "⚡", "♟️", "🎭", "📖", "♔", "👑", "🧪", "🐉", "🦊", "🤖", "👾", "🧙", "🦉"];
const Bar = ({ v, c }: { v: number; c: string }) => <div className="h-1.5 overflow-hidden rounded bg-white/10"><div className="h-full" style={{ width: `${Math.round(Math.abs(v) * 100)}%`, background: c }} /></div>;

async function engineMove(def: EngineDef, slot: string, fen: string, elo: number | null, ms: number): Promise<{ uci: string | null; info: string }> {
  if (def.kind === "builtin") {
    await tick(10);
    const vg = new VGame(configFor("standard"), fenToV(fen));
    const depth = elo === null ? 4 : elo < 1000 ? 1 : elo < 1500 ? 2 : elo < 2000 ? 3 : 4;
    const r = searchBest(vg, { depth, timeMs: ms, noise: elo === null ? 0 : Math.max(0, (2000 - elo) / 25) });
    return { uci: r.move ? r.move.from! + r.move.to + (r.move.promo || "") : null, info: `prof ${r.depth}` };
  }
  const e = getEngine(def, slot);
  await e.ready;
  if (elo === null) await e.setOption("UCI_LimitStrength", false);
  else { await e.setOption("UCI_LimitStrength", true); await e.setOption("UCI_Elo", Math.max(1320, Math.min(3190, elo))); }
  const r = await e.go(fen, { movetime: ms });
  return { uci: r.best, info: r.lines[0] ? `prof ${r.lines[0].depth} ${fmtScore(r.lines[0].cp, r.lines[0].mate)}` : "" };
}

export default function AIHub() {
  const [tab, setTab] = useState("opp");
  const [customs, setCustoms] = useCustomOpponents();
  const [customEng, setCustomEng] = useCustomEngines();
  const [st] = useStats();
  const [s] = useSettings();
  const engines: EngineDef[] = [...BASE_ENGINES, ...customEng.map((e) => ({ id: e.id, name: e.name, kind: "uci" as const, url: e.url, desc: "UCI personalizado", custom: true }))];
  const [play, setPlay] = useState<string | null>(null);
  // criador
  const blank: Persona = { id: "", name: "Meu Adversário", avatar: "🐉", desc: "Adversário personalizado", engineId: "sf-lite", elo: 1600, movetime: 500, aggression: 0.5, trades: 0, risk: 0.3, randomness: 0.3, center: 0.5, book: 0.5, bookPlies: 8 };
  const [draft, setDraft] = useState<Persona>(blank);
  // motores
  const [cname, setCname] = useState("");
  const [curl, setCurl] = useState("");
  const [testMsg, setTestMsg] = useState("");
  const [cmpFen, setCmpFen] = useState("r1bqkb1r/pppp1ppp/2n2n2/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4");
  const [cmpDepth, setCmpDepth] = useState(14);
  const [cmpRes, setCmpRes] = useState<{ name: string; score: string; best: string; pv: string; nodes: number; time: number; depth: number }[]>([]);
  const [cmpBusy, setCmpBusy] = useState(false);
  // arena
  const [A, setA] = useState("sf-lite");
  const [B, setB] = useState("minimax");
  const [eloA, setEloA] = useState<number | null>(2000);
  const [eloB, setEloB] = useState<number | null>(1500);
  const [games, setGames] = useState(4);
  const [ms, setMs] = useState(300);
  const [run, setRun] = useState(false);
  const [res, setRes] = useState({ a: 0, b: 0, d: 0, done: 0 });
  const [live, setLive] = useState<ClassicGame | null>(null);
  const [log, setLog] = useState<string[]>([]);
  const [arenaMsg, setArenaMsg] = useState("");
  const abort = useRef(false);

  const startArena = async () => {
    const dA = engines.find((e) => e.id === A)!, dB = engines.find((e) => e.id === B)!;
    abort.current = false; setRun(true); setLog([]); setArenaMsg("");
    const r = { a: 0, b: 0, d: 0, done: 0 };
    setRes(r);
    const pgns: string[] = [];
    try {
      for (let g = 0; g < games && !abort.current; g++) {
        const aWhite = g % 2 === 0;
        const game = new ClassicGame();
        setLive(game);
        for (const x of [dA, dB]) if (x.kind === "uci") await getEngine(x, x === dA ? "arenaA" : "arenaB").newGame();
        let ply = 0;
        while (!game.status().over && ply < 240 && !abort.current) {
          const whiteTurn = game.turn() === "w";
          const useA = whiteTurn === aWhite;
          const { uci } = await engineMove(useA ? dA : dB, useA ? "arenaA" : "arenaB", game.fen(), useA ? eloA : eloB, ms);
          if (!uci) break;
          if (!game.play({ from: uci.slice(0, 2), to: uci.slice(2, 4), promo: uci[4] })) { setArenaMsg("Motor devolveu lance ilegal: " + uci); break; }
          ply++;
          setLive(Object.assign(Object.create(Object.getPrototypeOf(game)), game));
          if (ply % 2 === 0) await tick(5);
        }
        if (abort.current) break;
        const st2 = game.status();
        const result = st2.over ? st2.result : "1/2-1/2";
        if (result === "1/2-1/2") r.d++;
        else if ((result === "1-0") === aWhite) r.a++;
        else r.b++;
        r.done++;
        setRes({ ...r });
        pgns.push(game.pgn({ White: aWhite ? dA.name : dB.name, Black: aWhite ? dB.name : dA.name, Result: result }));
        setLog((l) => [`Partida ${g + 1}: ${aWhite ? dA.name : dB.name} (B) × ${aWhite ? dB.name : dA.name} (P) → ${result} · ${st2.reason || "limite de lances"} · ${ply} lances`, ...l]);
      }
    } catch (e) { setArenaMsg("Erro: " + (e as Error).message); }
    if (r.done > 0) bump((x) => { x.arena.unshift({ id: Math.random().toString(36).slice(2, 8), date: Date.now(), a: `${dA.name}${eloA ? ` (${eloA})` : ""}`, b: `${dB.name}${eloB ? ` (${eloB})` : ""}`, games: r.done, wa: r.a, wb: r.b, draws: r.d, movetime: ms, pgns }); x.arena = x.arena.slice(0, 20); x.xp += 40; });
    setRun(false);
  };

  const compare = async () => {
    try { new Chess(cmpFen); } catch { setCmpRes([]); setTestMsg("FEN inválido"); return; }
    setCmpBusy(true); setCmpRes([]); setTestMsg("");
    const out: typeof cmpRes = [];
    for (const d of engines) {
      const t0 = performance.now();
      try {
        if (d.kind === "builtin") {
          const vg = new VGame(configFor("standard"), fenToV(cmpFen));
          const r = searchBest(vg, { depth: Math.min(cmpDepth, 5), timeMs: 4000 });
          const sign = new Chess(cmpFen).turn() === "w" ? 1 : -1;
          out.push({ name: d.name, score: ((r.score * sign) / 100).toFixed(2), best: r.move ? new Chess(cmpFen).move({ from: r.move.from!, to: r.move.to, promotion: r.move.promo }).san : "—", pv: "(sem PV)", nodes: r.nodes, time: Math.round(performance.now() - t0), depth: r.depth });
        } else {
          const e = getEngine(d, "cmp");
          const r = await e.go(cmpFen, { depth: cmpDepth, multipv: 1 });
          const l = r.lines[0];
          const sign = new Chess(cmpFen).turn() === "w" ? 1 : -1;
          out.push({ name: d.name, score: l ? fmtScore(l.cp !== undefined ? l.cp * sign : undefined, l.mate !== undefined ? l.mate * sign : undefined) : "—", best: l ? pvToSan(cmpFen, l.pv, 1)[0] : "—", pv: l ? pvToSan(cmpFen, l.pv, 8).join(" ") : "", nodes: l?.nodes ?? 0, time: Math.round(performance.now() - t0), depth: l?.depth ?? 0 });
        }
      } catch (e) { out.push({ name: d.name, score: "erro", best: (e as Error).message, pv: "", nodes: 0, time: 0, depth: 0 }); }
      setCmpRes([...out]);
    }
    setCmpBusy(false);
  };
  const testEngine = async () => {
    setTestMsg("Testando…");
    try {
      const e = new UciEngine(curl);
      await e.ready;
      const r = await e.go("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1", { depth: 6 });
      e.quit();
      setTestMsg(`✔ Motor respondeu: melhor lance ${r.best}.`);
    } catch (x) { setTestMsg("✖ Falhou: " + (x as Error).message); }
  };
  const all = [...PERSONAS, ...customs];
  const tabs = [["opp", "Adversários"], ["create", "Criar adversário"], ["engines", "Motores e comparação"], ["arena", "Arena IA × IA"]];

  if (play) {
    return <div className="mx-auto max-w-6xl"><button className="btn mb-3" onClick={() => setPlay(null)}>← Adversários</button><PlayClient initial={{ variant: "standard", mode: "ai", personaId: play, min: 0 }} /></div>;
  }
  return (
    <div className="mx-auto max-w-6xl">
      <h1 className="h1">Central de IAs de Xadrez</h1>
      <p className="muted mb-3 max-w-3xl">Os adversários usam motores reais (Stockfish 17.1 em WebAssembly e o motor próprio Minimax). A personalidade altera de fato a escolha: o motor calcula as 5 melhores linhas (MultiPV) e o estilo — agressividade, trocas, risco, centro, livro de aberturas e aleatoriedade — decide entre elas. A força vem de UCI_Elo/Skill Level.</p>
      <div className="tabs">{tabs.map(([k, l]) => <button key={k} className={`tab ${tab === k ? "tab-on" : ""}`} onClick={() => setTab(k)}>{l}</button>)}</div>
      {tab === "opp" && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {all.map((p) => (
            <div key={p.id} className="panel relative overflow-hidden p-4" style={{ borderTop: `3px solid ${p.color || "var(--accent)"}` }}>
              <div className="flex items-center gap-3"><span className="text-4xl">{p.avatar}</span><div><b>{p.name}</b><p className="muted text-xs">~{p.elo} Elo · {engines.find((e) => e.id === p.engineId)?.name ?? p.engineId}{st.beat.includes(p.id) ? " · ✔ vencido" : ""}</p></div></div>
              <p className="muted my-2 text-xs">{p.desc}</p>
              <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-[10px] uppercase opacity-80">
                <span>Agressão<Bar v={p.aggression} c="#ef4444" /></span><span>Trocas<Bar v={(p.trades + 1) / 2} c="#38bdf8" /></span><span>Risco<Bar v={p.risk} c="#f59e0b" /></span><span>Imprevisível<Bar v={p.randomness} c="#a78bfa" /></span>
              </div>
              <div className="mt-3 flex gap-2"><button className="btn btn-primary flex-1" onClick={() => setPlay(p.id)}>Jogar contra</button>{p.custom && <button className="btn" onClick={() => setCustoms(customs.filter((c) => c.id !== p.id))}>🗑</button>}</div>
            </div>
          ))}
        </div>
      )}
      {tab === "create" && (
        <div className="grid gap-4 md:grid-cols-2">
          <div className="panel space-y-3 p-4">
            <div className="flex gap-2"><input className="input" value={draft.name} maxLength={30} onChange={(e) => setDraft({ ...draft, name: e.target.value })} /></div>
            <div><span className="label">Avatar</span><div className="flex flex-wrap gap-1">{AVATARS.map((a) => <button key={a} className={`h-9 w-9 rounded-lg text-xl ${draft.avatar === a ? "bg-[var(--accent)]" : "bg-white/10"}`} onClick={() => setDraft({ ...draft, avatar: a })}>{a}</button>)}</div></div>
            <div><span className="label">Motor</span><select className="input" value={draft.engineId} onChange={(e) => setDraft({ ...draft, engineId: e.target.value })}>{engines.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}</select></div>
            {([["elo", "Força aproximada (Elo)", 400, 3190, 10], ["movetime", "Tempo de pensamento (ms)", 50, 5000, 50]] as const).map(([k, l, mn, mx, stp]) => <div key={k}><span className="label">{l}: {draft[k]}</span><input type="range" className="w-full" min={mn} max={mx} step={stp} value={draft[k]} onChange={(e) => setDraft({ ...draft, [k]: +e.target.value })} /></div>)}
          </div>
          <div className="panel space-y-3 p-4">
            {([["aggression", "Agressividade", 0, 1], ["trades", "Preferência por trocas (−evita, +busca)", -1, 1], ["risk", "Tendência a assumir riscos", 0, 1], ["randomness", "Imprevisibilidade", 0, 1], ["center", "Preferência por centro/desenvolvimento", 0, 1], ["book", "Uso do livro de aberturas", 0, 1]] as const).map(([k, l, mn, mx]) => <div key={k}><span className="label">{l}: {draft[k].toFixed(2)}</span><input type="range" className="w-full" min={mn} max={mx} step={0.05} value={draft[k]} onChange={(e) => setDraft({ ...draft, [k]: +e.target.value })} /></div>)}
            <div><span className="label">Cor do cartão</span><input type="color" value={draft.color || "#f5b942"} onChange={(e) => setDraft({ ...draft, color: e.target.value })} /></div>
            <button className="btn btn-primary w-full" onClick={() => { setCustoms([...customs, { ...draft, id: "c-" + Math.random().toString(36).slice(2, 8), custom: true, bookPlies: Math.round(draft.book * 14) }]); setDraft(blank); setTab("opp"); }}>💾 Salvar adversário</button>
          </div>
        </div>
      )}
      {tab === "engines" && (
        <div className="space-y-4">
          <div className="grid gap-3 md:grid-cols-3">{engines.map((e) => <div key={e.id} className="panel p-3"><b>{e.name}</b><p className="muted text-xs">{e.desc}</p>{e.custom && <button className="btn mt-2" onClick={() => setCustomEng(customEng.filter((c) => c.id !== e.id))}>Remover</button>}</div>)}</div>
          <div className="panel p-4">
            <h3 className="mb-1 font-bold">Adicionar motor compatível com UCI</h3>
            <p className="muted mb-2 text-xs">Informe a URL de um script de Web Worker que fale UCI via postMessage (ex.: outra build do Stockfish.js ou Lc0/Fairy-Stockfish WASM hospedada no seu site, em /public). Exige CORS liberado. O teste carrega o motor e pede um lance.</p>
            <div className="flex flex-wrap gap-2"><input className="input !w-48" placeholder="Nome" value={cname} onChange={(e) => setCname(e.target.value)} /><input className="input flex-1" placeholder="/engines/meu-motor.js" value={curl} onChange={(e) => setCurl(e.target.value)} /><button className="btn" onClick={testEngine} disabled={!curl}>Testar</button><button className="btn btn-primary" disabled={!cname || !curl} onClick={() => { setCustomEng([...customEng, { id: "uci-" + Math.random().toString(36).slice(2, 7), name: cname, url: curl }]); setCname(""); setCurl(""); }}>Adicionar</button></div>
            {testMsg && <p className="mt-2 text-sm">{testMsg}</p>}
          </div>
          <div className="panel p-4">
            <h3 className="mb-2 font-bold">Comparar motores na mesma posição</h3>
            <textarea className="input font-mono text-xs" rows={2} value={cmpFen} onChange={(e) => setCmpFen(e.target.value)} />
            <div className="mt-2 flex items-center gap-2 text-sm">Prof. <input type="number" className="input !w-20" min={6} max={20} value={cmpDepth} onChange={(e) => setCmpDepth(+e.target.value)} /><button className="btn btn-primary" disabled={cmpBusy} onClick={compare}>{cmpBusy ? "Comparando…" : "Comparar todos"}</button></div>
            {cmpRes.length > 0 && <table className="mt-3 w-full text-sm"><thead><tr className="muted text-left text-xs"><th>Motor</th><th>Aval. (Brancas)</th><th>Melhor</th><th>Prof.</th><th>Nós</th><th>Tempo</th><th>Linha</th></tr></thead><tbody>{cmpRes.map((r) => <tr key={r.name} className="border-t border-[var(--border)]"><td className="py-1 font-semibold">{r.name}</td><td className="font-mono">{r.score}</td><td className="font-mono">{r.best}</td><td>{r.depth}</td><td>{r.nodes.toLocaleString()}</td><td>{r.time}ms</td><td className="font-mono text-xs">{r.pv}</td></tr>)}</tbody></table>}
          </div>
        </div>
      )}
      {tab === "arena" && (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,420px)_1fr]">
          <div>
            <div className="panel mb-3 space-y-2 p-3 text-sm">
              {([["Motor A", A, setA, eloA, setEloA], ["Motor B", B, setB, eloB, setEloB]] as const).map(([l, v, set, elo, setElo]) => (
                <div key={l} className="flex items-center gap-2"><b className="w-16">{l}</b><select className="input" value={v} onChange={(e) => set(e.target.value)}>{engines.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}</select>
                  <input type="number" className="input !w-24" placeholder="Elo" disabled={elo === null} value={elo ?? ""} min={1320} max={3190} onChange={(e) => setElo(+e.target.value)} /><label className="flex items-center gap-1 text-xs"><input type="checkbox" checked={elo === null} onChange={(e) => setElo(e.target.checked ? null : 1800)} />máx.</label></div>
              ))}
              <div className="flex items-center gap-2">Partidas <input type="number" min={1} max={20} className="input !w-20" value={games} onChange={(e) => setGames(+e.target.value)} /> Tempo/lance (ms) <input type="number" min={50} max={3000} step={50} className="input !w-24" value={ms} onChange={(e) => setMs(+e.target.value)} /></div>
              <p className="muted text-xs">As cores alternam a cada partida. Aviso: é preciso manter esta aba aberta durante a competição.</p>
              <div className="flex gap-2"><button className="btn btn-primary" disabled={run} onClick={startArena}>▶ Iniciar competição</button><button className="btn" disabled={!run} onClick={() => (abort.current = true)}>Parar</button></div>
              {arenaMsg && <p className="text-red-400">{arenaMsg}</p>}
            </div>
            {live && <Board2D width={8} height={8} pieces={live.pieces()} orientation="w" lastMove={(() => { const h = live.history(); const l = h[h.length - 1]; return l?.from ? [l.from, l.to] : null; })()} settings={{ ...s, animations: false }} />}
          </div>
          <div className="space-y-3">
            <div className="panel p-4"><h3 className="font-bold">Resultado ao vivo</h3><p className="mt-1 text-2xl font-black">{res.a} – {res.d} – {res.b} <span className="muted text-sm font-normal">(A – empates – B) · {res.done}/{games}</span></p><div className="mt-2 max-h-40 space-y-1 overflow-y-auto text-xs">{log.map((l, i) => <p key={i}>{l}</p>)}</div></div>
            <div className="panel p-4"><h3 className="mb-2 font-bold">Histórico de competições</h3>{st.arena.map((r) => <div key={r.id} className="mb-2 rounded-lg bg-white/5 p-2 text-sm"><b>{r.a}</b> × <b>{r.b}</b><br /><span className="muted text-xs">{new Date(r.date).toLocaleString()} · {r.games} partidas · {r.movetime}ms/lance</span> <span className="chip chip-on">{r.wa} – {r.draws} – {r.wb}</span></div>)}{!st.arena.length && <p className="muted text-sm">Nenhuma competição realizada.</p>}</div>
          </div>
        </div>
      )}
    </div>
  );
}
