"use client";
import { useMemo, useState } from "react";
import GamePanel from "@/components/GamePanel";
import { ClassicGame } from "@/lib/game";
import { OPENINGS, splitMoves, type Opening } from "@/lib/openings";
import { bump, useStats } from "@/lib/store";

function LineViewer({ moves }: { moves: string }) {
  const game = useMemo(() => {
    const g = new ClassicGame();
    for (const m of splitMoves(moves)) g.c.move(m);
    return g;
  }, [moves]);
  return <GamePanel key={moves} game={game} version={game.history().length} orientation="w" canMove={false} onMove={() => {}} />;
}

function Trainer({ moves, side }: { moves: string; side: "w" | "b" }) {
  const line = useMemo(() => splitMoves(moves), [moves]);
  const [game, setGame] = useState(() => {
    const current = new ClassicGame();
    if (side === "b" && line[0]) current.c.move(line[0]);
    return current;
  });
  const [v, setV] = useState(() => side === "b" && !!line[0] ? 1 : 0);
  const [msg, setMsg] = useState("");
  const [errs, setErrs] = useState(0);
  const [done, setDone] = useState(false);
  const idx = game.history().length;
  const reset = () => { const g = new ClassicGame(); setGame(g); setV(0); setMsg(""); setErrs(0); setDone(false); if (side === "b") { g.c.move(line[0]); setV((x) => x + 1); } };
  const afterUser = (g: ClassicGame) => {
    const n = g.history().length;
    if (n >= line.length) { setDone(true); setMsg(errs === 0 ? "🎉 Linha perfeita, sem erros!" : `Linha concluída com ${errs} erro(s). Repita até zerar!`); return; }
    setTimeout(() => { g.c.move(line[n]); setV((x) => x + 1); if (g.history().length >= line.length) { setDone(true); setMsg(errs === 0 ? "🎉 Linha perfeita!" : `Linha concluída com ${errs} erro(s).`); } }, 350);
  };
  const onMove = (m: { from?: string; to: string; promo?: string }) => {
    const expected = line[idx];
    const r = game.c.move({ from: m.from!, to: m.to, promotion: m.promo });
    if (r.san === expected) { setMsg("✔ Correto"); setV((x) => x + 1); afterUser(game); }
    else { game.c.undo(); setErrs((e) => e + 1); setMsg(errs >= 1 ? `✖ Não é essa. O lance da teoria é ${expected}.` : "✖ Não é o lance da teoria. Tente novamente."); setV((x) => x + 1); }
  };
  const turn = game.turn();
  return (
    <GamePanel key={moves + side} game={game} version={v} orientation={side} canMove={!done && turn === side && idx < line.length} onMove={onMove} hideMoves side={
      <div className="panel p-3">
        <p className="mb-1 font-semibold">Treino de memorização — você joga de {side === "w" ? "Brancas" : "Pretas"}</p>
        <p className="muted text-xs">Lance {Math.min(idx + 1, line.length)} de {line.length}. Joque os lances da linha; o adversário responde automaticamente.</p>
        <p className="mt-2 text-sm">{msg}</p>
        <div className="mt-2 flex gap-2"><button className="btn btn-primary" onClick={reset}>Reiniciar</button><button className="btn" onClick={() => setMsg(`Dica: ${line[idx] ?? "—"}`)}>💡 Revelar</button></div>
      </div>
    } />
  );
}

export default function Openings() {
  const [st] = useStats();
  const [fam, setFam] = useState("Todas");
  const [q, setQ] = useState("");
  const [sel, setSel] = useState<Opening>(OPENINGS[0]);
  const [tab, setTab] = useState("view");
  const [lineI, setLineI] = useState(0);
  const [side, setSide] = useState<"w" | "b">("w");
  const [rep, setRep] = useState<{ moves: string; side: "w" | "b" } | null>(null);
  const fams = ["Todas", ...new Set(OPENINGS.map((o) => o.family))];
  const list = OPENINGS.filter((o) => (fam === "Todas" || o.family === fam) && o.name.toLowerCase().includes(q.toLowerCase()));
  const lines = [{ name: "Linha principal", moves: sel.moves, note: sel.summary }, ...sel.variations, ...sel.traps.map((t) => ({ ...t, name: "⚠ " + t.name }))];
  const line = lines[Math.min(lineI, lines.length - 1)];
  const pick = (o: Opening) => { setSel(o); setLineI(0); setRep(null); };
  return (
    <div className="mx-auto max-w-7xl">
      <h1 className="h1">Aberturas</h1>
      <p className="muted mb-3">{OPENINGS.length} aberturas com variações, ideias, armadilhas, pontos fortes e fracos, tabuleiro interativo, treino de memorização e repertório pessoal. Todos os lances são validados pelo chess.js.</p>
      <div className="grid gap-4 lg:grid-cols-[250px_1fr]">
        <div className="panel max-h-[80vh] overflow-y-auto p-2">
          <input className="input mb-2" placeholder="Buscar…" value={q} onChange={(e) => setQ(e.target.value)} />
          <div className="mb-2 flex flex-wrap gap-1">{fams.map((f) => <button key={f} className={`chip ${fam === f ? "chip-on" : ""}`} onClick={() => setFam(f)}>{f}</button>)}</div>
          {list.map((o) => <button key={o.id} onClick={() => pick(o)} className={`block w-full rounded-lg px-2 py-1.5 text-left text-sm hover:bg-white/10 ${sel.id === o.id ? "bg-[var(--accent)] font-semibold text-black" : ""}`}>{o.name}<span className="ml-1 text-[10px] opacity-60">{o.eco}</span></button>)}
          <p className="muted mt-3 px-1 text-xs">Meu repertório ({st.repertoire.length})</p>
          {st.repertoire.map((r) => <div key={r.id} className="flex items-center justify-between rounded px-2 py-1 text-xs hover:bg-white/10"><button className="text-left" onClick={() => { setRep({ moves: r.moves, side: r.side }); setTab("train"); }}>{r.side === "w" ? "♔" : "♚"} {r.name}</button><button onClick={() => bump((s) => void (s.repertoire = s.repertoire.filter((x) => x.id !== r.id)))}>✕</button></div>)}
        </div>
        <div>
          <h2 className="text-xl font-bold">{sel.name} <span className="chip">{sel.eco}</span></h2>
          <p className="muted mb-2 text-sm">{sel.summary}</p>
          <div className="tabs">{[["view", "Tabuleiro e variações"], ["ideas", "Ideias e análise"], ["train", "Treinar de memória"]].map(([k, l]) => <button key={k} className={`tab ${tab === k ? "tab-on" : ""}`} onClick={() => setTab(k)}>{l}</button>)}</div>
          {tab === "view" && (
            <div>
              <div className="mb-3 flex flex-wrap gap-1.5">{lines.map((l, i) => <button key={l.name} className={`chip ${lineI === i ? "chip-on" : ""}`} onClick={() => setLineI(i)}>{l.name}</button>)}</div>
              <LineViewer moves={line.moves} />
              <div className="panel mt-3 p-3 text-sm"><p className="font-mono">{splitMoves(line.moves).map((m, i) => (i % 2 === 0 ? `${i / 2 + 1}. ${m}` : m)).join(" ")}</p>{line.note && <p className="muted mt-1">{line.note}</p>}
                <button className="btn mt-2" onClick={() => bump((s) => { s.repertoire.push({ id: Math.random().toString(36).slice(2, 8), name: `${sel.name} — ${line.name}`, side: sel.moves.startsWith("e4 c5") ? "b" : side, moves: line.moves }); })}>➕ Adicionar ao meu repertório</button></div>
            </div>
          )}
          {tab === "ideas" && (
            <div className="grid gap-3 md:grid-cols-2">
              <div className="panel p-3"><h4 className="label">Ideias estratégicas</h4><ul className="list-disc pl-5 text-sm">{sel.ideas.map((i) => <li key={i}>{i}</li>)}</ul></div>
              <div className="panel p-3"><h4 className="label">Armadilhas</h4>{sel.traps.length ? sel.traps.map((t) => <div key={t.name} className="mb-2 text-sm"><b>{t.name}</b><p className="font-mono text-xs">{t.moves}</p><p className="muted">{t.note}</p></div>) : <p className="muted text-sm">Sem armadilhas catalogadas.</p>}</div>
              <div className="panel p-3"><h4 className="label text-green-400">Pontos fortes</h4><ul className="list-disc pl-5 text-sm">{sel.pros.map((i) => <li key={i}>{i}</li>)}</ul></div>
              <div className="panel p-3"><h4 className="label text-red-400">Pontos fracos</h4><ul className="list-disc pl-5 text-sm">{sel.cons.map((i) => <li key={i}>{i}</li>)}</ul></div>
            </div>
          )}
          {tab === "train" && (
            <div>
              <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
                {!rep && <>Linha: <select className="input !w-64" value={lineI} onChange={(e) => setLineI(+e.target.value)}>{lines.map((l, i) => <option key={l.name} value={i}>{l.name}</option>)}</select>
                  Lado: <button className={`chip ${side === "w" ? "chip-on" : ""}`} onClick={() => setSide("w")}>Brancas</button><button className={`chip ${side === "b" ? "chip-on" : ""}`} onClick={() => setSide("b")}>Pretas</button></>}
                {rep && <><span className="chip chip-on">Treinando repertório</span><button className="btn" onClick={() => setRep(null)}>Sair</button></>}
              </div>
              <Trainer key={`${rep ? rep.moves : line.moves}:${rep ? rep.side : side}`} moves={rep ? rep.moves : line.moves} side={rep ? rep.side : side} />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
