"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import GamePanel from "./GamePanel";
import { ClassicGame } from "@/lib/game";
import { bump } from "@/lib/store";
import { playSound } from "@/lib/sound";
import { publicAsset } from "@/lib/deployment";

export interface Puzzle {
  fen: string;
  turn: string;
  n?: number;
  pv?: string[];
  san?: string[];
  cp?: number;
  best?: string;
  move?: string;
  uci?: string;
  loss?: number;
  cls?: string;
}
type Cat = "m1" | "m2" | "m3" | "tac" | "def" | "blunder";
let cache: Record<Cat, Puzzle[]> | null = null;
export async function loadPuzzles() {
  if (cache) return cache;
  const r = await fetch(publicAsset("/data/puzzles.json"));
  cache = await r.json();
  return cache!;
}
export const CAT_LABEL: Record<Cat, string> = { m1: "Mate em 1", m2: "Mate em 2", m3: "Mate em 3", tac: "Melhor lance (tática)", def: "Defesa difícil", blunder: "Identificar erros" };

function rng(seed: number) {
  let a = seed;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export default function PuzzleRunner({ cat, count, seed, onDone, onResult }: { cat: Cat; count?: number; seed?: number; onDone?: (solved: number) => void; onResult?: (ok: boolean) => void }) {
  const [all, setAll] = useState<Puzzle[] | null>(null);
  const [idx, setIdx] = useState(0);
  const [solved, setSolved] = useState(0);
  const [version, setVersion] = useState(0);
  const [step, setStep] = useState(0);
  const [state, setState] = useState<"play" | "ok" | "fail" | "shown">("play");
  const [msg, setMsg] = useState("");
  const [hint, setHint] = useState<[string, string] | null>(null);
  const [finished, setFinished] = useState(false);
  const [fails, setFails] = useState(0);
  const [choice, setChoice] = useState<string | null>(null);

  useEffect(() => {
    void loadPuzzles().then((d) => {
      const r = rng(seed ?? Math.floor(Math.random() * 1e9));
      const list = [...(d[cat] || [])].map((p) => [r(), p] as const).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
      setAll(count ? list.slice(0, count) : list);
    });
  }, [cat, count, seed]);

  const pz = all?.[idx];
  const game = useMemo(() => (pz ? new ClassicGame(pz.fen) : null), [pz]);
  const orientation = pz ? (pz.fen.split(" ")[1] as "w" | "b") : "w";

  const record = useCallback((ok: boolean) => {
    bump((s) => {
      if (ok) { s.puzzles.solved++; s.xp += 10; } else s.puzzles.failed++;
      const c = (s.puzzles.byCat[cat] ||= { s: 0, f: 0 });
      if (ok) c.s++; else c.f++;
      s.puzzles.log = [...s.puzzles.log, { t: Date.now(), cat, ok }].slice(-200);
      s.day.puzzles++;
    });
    onResult?.(ok);
  }, [cat, onResult]);

  const next = () => {
    if (!all) return;
    setState("play"); setStep(0); setMsg(""); setHint(null); setFails(0); setChoice(null);
    if (count && idx + 1 >= all.length) { setFinished(true); onDone?.(solved); return; }
    setIdx((i) => (i + 1) % all.length);
  };

  if (!all) return <p className="p-4">Carregando problemas…</p>;
  if (!all.length || !pz || !game) return <p className="p-4">Sem problemas nesta categoria.</p>;
  if (finished) return <div className="panel p-4 text-center">Concluído: {solved}/{all.length} resolvidos. <button className="btn ml-2" onClick={() => { setFinished(false); setIdx(0); setSolved(0); }}>Repetir</button></div>;

  const finish = (ok: boolean) => {
    setState(ok ? "ok" : "fail");
    if (ok) { setSolved((s) => s + 1); playSound("end", 0.4); }
    record(ok);
  };

  const onMove = (m: { from?: string; to: string; promo?: string }) => {
    if (state !== "play" || cat === "blunder") return;
    const uci = (m.from ?? "") + m.to + (m.promo ?? "");
    const expected = cat === "tac" || cat === "def" ? [pz.best!] : [pz.pv![step]];
    const r = game.play(m);
    if (!r) return;
    const st = game.status();
    const okMove = uci === expected[0] || ((cat === "m1" || cat === "m2" || cat === "m3") && st.over && st.reason === "Xeque-mate");
    if (!okMove) {
      game.undo();
      setFails((f) => f + 1);
      setMsg("Não é esse. Tente de novo — ou peça uma dica.");
      setVersion((v) => v + 1);
      playSound("error", 0.3);
      if (fails + 1 >= 3) setHint(null);
      return;
    }
    setMsg("");
    setHint(null);
    setVersion((v) => v + 1);
    if (cat === "tac" || cat === "def") return finish(true);
    if (st.over || step + 1 >= pz.pv!.length) return finish(true);
    // resposta do adversário
    const reply = pz.pv![step + 1];
    setStep(step + 2);
    setTimeout(() => {
      game.play({ from: reply.slice(0, 2), to: reply.slice(2, 4), promo: reply[4] });
      setVersion((v) => v + 1);
    }, 450);
  };

  const answerBlunder = (c: string) => {
    setChoice(c);
    const ok = c === pz.cls;
    setState(ok ? "ok" : "fail");
    if (ok) setSolved((s) => s + 1);
    record(ok);
  };
  const expectedUci = cat === "tac" || cat === "def" ? pz.best : pz.pv?.[step];
  const showSolution = () => {
    setState("shown");
    if (expectedUci) setHint([expectedUci.slice(0, 2), expectedUci.slice(2, 4)]);
    record(false);
  };
  const title = cat === "blunder" ? "O lance foi bom ou um erro?" : `${pz.turn} jogam e ${cat.startsWith("m") ? `dão mate em ${pz.n}` : cat === "def" ? "precisam defender" : "ganham vantagem"}`;

  return (
    <div>
      <GamePanel
        game={game}
        version={version}
        orientation={orientation}
        canMove={state === "play" && cat !== "blunder"}
        onMove={onMove}
        hideMoves
        arrows={hint ? [hint] : cat === "blunder" && state !== "play" && pz.uci ? [[pz.uci.slice(0, 2), pz.uci.slice(2, 4)]] : undefined}
        side={
          <div className="panel p-3">
            <div className="mb-1 flex justify-between text-xs"><span className="chip">{CAT_LABEL[cat]}</span><span>{count ? `${idx + 1}/${all.length}` : `${solved} resolvidos`}</span></div>
            <p className="my-2 font-semibold">{title}</p>
            {cat === "blunder" && (
              <>
                <p className="text-sm">Lance jogado por {pz.turn}: <b className="font-mono text-lg text-[var(--accent)]">{pz.move}</b></p>
                <div className="mt-2 grid grid-cols-2 gap-1.5">
                  {["bom", "imprecisão", "erro", "blunder"].map((c) => <button key={c} disabled={state !== "play"} className={`btn ${choice === c ? (c === pz.cls ? "btn-primary" : "btn-danger") : ""}`} onClick={() => answerBlunder(c)}>{c}</button>)}
                </div>
                {state !== "play" && <p className="mt-2 text-sm">{state === "ok" ? "✔ Correto!" : `✖ Era “${pz.cls}”.`} Perda segundo o Stockfish: <b>{((pz.loss ?? 0) / 100).toFixed(2)}</b> peões. Melhor lance: <b className="font-mono">{pz.best}</b>.</p>}
              </>
            )}
            {cat !== "blunder" && state === "play" && (
              <>
                <p className="muted text-xs">Arraste ou clique para jogar o lance correto.</p>
                {msg && <p className="mt-2 text-sm text-amber-300">{msg}</p>}
                <div className="mt-2 grid grid-cols-2 gap-1.5">
                  <button className="btn" onClick={() => expectedUci && setHint([expectedUci.slice(0, 2), expectedUci.slice(0, 2)])}>💡 Dica</button>
                  <button className="btn" onClick={showSolution}>Ver solução</button>
                </div>
              </>
            )}
            {state === "ok" && cat !== "blunder" && <p className="mt-2 text-sm text-green-400">✔ Resolvido! {pz.san ? `Linha: ${pz.san.join(" ")}` : ""}</p>}
            {(state === "fail" || state === "shown") && cat !== "blunder" && <p className="mt-2 text-sm text-amber-300">Solução: <b className="font-mono">{pz.san?.join(" ")}</b></p>}
            {state !== "play" && <button className="btn btn-primary mt-3 w-full" onClick={next}>Próximo →</button>}
          </div>
        }
      />
    </div>
  );
}
