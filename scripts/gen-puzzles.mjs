// Gera problemas táticos REAIS: posições aleatórias analisadas com Stockfish 17.1 (WASM em Node).
import { spawn } from "node:child_process";
import { Chess } from "chess.js";
import fs from "node:fs";
const sf = spawn("node", ["public/engines/stockfish-17.1-lite-single-03e3232.js"]);
let buf = ""; const waiters = [];
sf.stdout.on("data", (d) => { buf += d.toString(); let i; while ((i = buf.indexOf("\n")) >= 0) { const l = buf.slice(0, i).trim(); buf = buf.slice(i + 1); waiters.forEach((w) => w(l)); } });
const send = (c) => sf.stdin.write(c + "\n");
function until(pred) { return new Promise((res) => { const w = (l) => { if (pred(l)) { waiters.splice(waiters.indexOf(w), 1); res(l); } }; waiters.push(w); }); }
async function analyse(fen, depth, mpv) {
  const lines = new Map();
  const w = (l) => { if (l.startsWith("info") && l.includes(" pv ")) { const t = l.split(/\s+/); const g = (k) => t[t.indexOf(k) + 1]; const si = t.indexOf("score"); const o = { depth: +g("depth"), pv: t.slice(t.indexOf("pv") + 1) }; if (si >= 0) { if (t[si + 1] === "cp") o.cp = +t[si + 2]; else if (t[si + 1] === "mate") o.mate = +t[si + 2]; } lines.set(+(g("multipv") || 1), o); } };
  waiters.push(w);
  send(`setoption name MultiPV value ${mpv}`); send(`position fen ${fen}`); send(`go depth ${depth}`);
  await until((l) => l.startsWith("bestmove"));
  waiters.splice(waiters.indexOf(w), 1);
  return [...lines.entries()].sort((a, b) => a[0] - b[0]).map((x) => x[1]);
}
const cp = (l) => (l.mate !== undefined ? (l.mate > 0 ? 10000 - l.mate : -10000 - l.mate) : l.cp ?? 0);
send("uci"); await until((l) => l === "uciok"); send("isready"); await until((l) => l === "readyok");
const quota = { m1: 30, m2: 30, m3: 24, tac: 70, def: 30, blunder: 48 };
const out = { m1: [], m2: [], m3: [], tac: [], def: [], blunder: [] };
const full = () => Object.keys(quota).every((k) => out[k].length >= quota[k]);
const start = Date.now(); const budget = (+process.env.BUDGET || 480) * 1000; let n = 0;
const seen = new Set();
function randomPos() {
  const c = new Chess(); const plies = 10 + Math.floor(Math.random() * 40);
  for (let i = 0; i < plies; i++) { const ms = c.moves({ verbose: true }); if (!ms.length) return null; const caps = ms.filter((m) => m.isCapture()); const m = Math.random() < 0.35 && caps.length ? caps[Math.floor(Math.random() * caps.length)] : ms[Math.floor(Math.random() * ms.length)]; c.move(m.san); }
  return c.isGameOver() ? null : c;
}
while (!full() && Date.now() - start < budget) {
  const c = randomPos(); if (!c) continue; const fen = c.fen(); if (seen.has(fen)) continue; seen.add(fen); n++;
  const lines = await analyse(fen, 11, 2); if (!lines.length) continue;
  const a = lines[0], b = lines[1];
  const turn = c.turn() === "w" ? "Brancas" : "Pretas";
  const sanPv = (pv) => { const t = new Chess(fen); const r = []; for (const u of pv.slice(0, 7)) { try { r.push(t.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }).san); } catch { break; } } return r; };
  if (a.mate > 0 && a.mate <= 3 && (!b || b.mate === undefined || b.mate <= 0 || b.mate > a.mate)) {
    const k = "m" + a.mate; if (out[k].length < quota[k]) out[k].push({ fen, turn, n: a.mate, pv: a.pv.slice(0, a.mate * 2 - 1), san: sanPv(a.pv.slice(0, a.mate * 2 - 1)) });
  } else if (a.mate === undefined && b && a.cp >= 250 && a.cp <= 1200 && cp(b) < a.cp - 250 && out.tac.length < quota.tac) {
    out.tac.push({ fen, turn, cp: a.cp, best: a.pv[0], pv: a.pv.slice(0, 5), san: sanPv(a.pv.slice(0, 5)) });
  } else if (a.mate === undefined && b && a.cp >= -250 && a.cp <= 60 && cp(b) < a.cp - 250 && out.def.length < quota.def) {
    out.def.push({ fen, turn, cp: a.cp, best: a.pv[0], pv: a.pv.slice(0, 5), san: sanPv(a.pv.slice(0, 5)) });
  }
  // identificação de erros: lance aleatório avaliado
  if (out.blunder.length < quota.blunder && a.mate === undefined) {
    const ms = c.moves({ verbose: true }); const m = ms[Math.floor(Math.random() * ms.length)];
    const t = new Chess(fen); t.move(m.san);
    if (!t.isGameOver()) {
      const after = await analyse(t.fen(), 10, 1); const sc = -cp(after[0]); const loss = a.cp !== undefined ? a.cp - sc : 0;
      const cls = loss < 40 ? "bom" : loss < 120 ? "imprecisão" : loss < 300 ? "erro" : "blunder";
      const count = out.blunder.filter((x) => x.cls === cls).length;
      if (count < quota.blunder / 4 && Math.abs(a.cp) < 600) out.blunder.push({ fen, turn, move: m.san, uci: m.from + m.to + (m.promotion || ""), loss: Math.max(0, loss), cls, best: sanPv(a.pv.slice(0, 1))[0] });
    }
  }
  if (n % 25 === 0) { console.log(n, Object.fromEntries(Object.entries(out).map(([k, v]) => [k, v.length])), Math.round((Date.now() - start) / 1000) + "s"); fs.writeFileSync("public/data/puzzles.json", JSON.stringify(out)); }
}
fs.writeFileSync("public/data/puzzles.json", JSON.stringify(out));
console.log("FIM", n, Object.fromEntries(Object.entries(out).map(([k, v]) => [k, v.length])));
send("quit"); process.exit(0);
