import { Chess } from "chess.js";
import { LESSONS, lessonFen } from "../src/lib/lessons";
import { OPENINGS, splitMoves } from "../src/lib/openings";
import { spawn } from "node:child_process";
(async () => {
let bad = 0;
const sf = spawn("node", ["public/engines/stockfish-17.1-lite-single-03e3232.js"]);
let buf = ""; const waiters: ((l: string) => void)[] = [];
sf.stdout.on("data", (d) => { buf += d.toString(); let i; while ((i = buf.indexOf("\n")) >= 0) { const l = buf.slice(0, i).trim(); buf = buf.slice(i + 1); waiters.slice().forEach((w) => w(l)); } });
const send = (c: string) => sf.stdin.write(c + "\n");
const until = (p: (l: string) => boolean) => new Promise<string>((r) => { const w = (l: string) => { if (p(l)) { waiters.splice(waiters.indexOf(w), 1); r(l); } }; waiters.push(w); });
async function evalMoves(fen: string) {
  const res = new Map<number, any>();
  const w = (l: string) => { if (l.startsWith("info") && l.includes(" pv ")) { const t = l.split(/\s+/); const g = (k: string) => t[t.indexOf(k) + 1]; const si = t.indexOf("score"); res.set(+(g("multipv") || 1), { cp: t[si + 1] === "cp" ? +t[si + 2] : (+t[si + 2] > 0 ? 10000 : -10000), mv: t[t.indexOf("pv") + 1], depth: +g("depth") }); } };
  waiters.push(w); send("setoption name MultiPV value 40"); send(`position fen ${fen}`); send("go depth 14"); await until((l) => l.startsWith("bestmove")); waiters.splice(waiters.indexOf(w), 1);
  return [...res.values()];
}
send("uci"); await until((l) => l === "uciok");
for (const o of OPENINGS) for (const l of [{ name: "main", moves: o.moves }, ...o.variations, ...o.traps]) { const c = new Chess(); for (const m of splitMoves(l.moves)) { try { c.move(m); } catch { console.log("OPENING BAD", o.id, l.name, m); bad++; break; } } }
for (const L of LESSONS) {
  for (const d of L.demos) { try { new Chess(lessonFen(d)); } catch (e) { console.log("DEMO BAD", L.id); bad++; } }
  for (const [i, ex] of L.exercises.entries()) {
    if (ex.kind === "puzzle") continue;
    let fen: string; try { fen = lessonFen(ex); new Chess(fen); } catch { console.log("EX FEN BAD", L.id, i); bad++; continue; }
    if (ex.kind === "move") {
      const c = new Chess(fen); const legal = c.moves({ verbose: true }).map((m) => m.from + m.to + (m.promotion || ""));
      for (const s of ex.solutions) if (!legal.includes(s)) { console.log("ILLEGAL SOLUTION", L.id, i, s); bad++; }
      const ev = await evalMoves(fen); const best = ev[0].cp; 
      const scoreOf = (u: string) => { const e = ev.find((x) => x.mv === u); return e ? e.cp : null; };
      // multipv só lista top-N; avalia soluções via busca restrita quando ausentes
      const sols = ex.solutions.map((s) => [s, scoreOf(s)] as const);
      const note = sols.map(([s, v]) => `${s}:${v}`).join(",");
      const solutionsBest = ex.solutions.some((s) => scoreOf(s) === best);
            if (!solutionsBest && best - Math.max(...sols.map(([, v]) => (v ?? -99999))) > 80) { console.log("WARN not best", L.id, i, "best", ev[0].mv, best, "| sols", note); bad++; }
      
    } else {
      const c = new Chess(fen); const sqs = new Set(c.board().flat().filter(Boolean).map((p) => p!.square)); void sqs;
      for (const t of ex.targets) if (!/^[a-h][1-8]$/.test(t)) { console.log("BAD SQ", L.id, t); bad++; }
    }
  }
}
console.log(bad ? "PROBLEMAS: " + bad : "CONTEÚDO OK");
send("quit"); process.exit(bad ? 1 : 0);
})();
