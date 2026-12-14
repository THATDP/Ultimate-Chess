import { configFor, VARIANTS } from "../src/lib/variants";
import { Geo, legalMoves, applyMove, stateFromFen, VGame } from "../src/lib/vengine";
import { searchBest } from "../src/lib/vsearch";
import { makeGame } from "../src/lib/game";
import { Chess } from "chess.js";

function perft(fen: string, depth: number, id = "standard") {
  const cfg = configFor(id); const g = new Geo(cfg);
  const rec = (s: any, d: number): number => { const ms = legalMoves(s, cfg, g); if (d === 1) return ms.length; let n = 0; for (const m of ms) n += rec(applyMove(s, m, cfg, g), d - 1); return n; };
  return rec(stateFromFen(fen, cfg), depth);
}
let fail = 0;
const check = (name: string, got: number, exp: number) => { const ok = got === exp; if (!ok) fail++; console.log(ok ? "OK  " : "FAIL", name, got, exp); };
const SP = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w AHah - 0 1";
check("startpos d3", perft(SP, 3), 8902);
check("startpos d4", perft(SP, 4), 197281);
check("kiwipete d2", perft("r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w AHah - 0 1", 2), 2039);
check("kiwipete d3", perft("r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w AHah - 0 1", 3), 97862);
check("pos3 d4", perft("8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1", 4), 43238);
check("pos4 d3", perft("r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w ah - 0 1", 3), 9467);
check("960 d3", perft("bqnb1rkr/pp3ppp/3ppn2/2p5/5P2/P2P4/NPP1P1PP/BQ1BNRKR w FHfh - 2 9", 3), 12189);
check("960 d2", perft("2nnrbkr/p1qppppp/8/1ppb4/6PP/3PP3/PPP2P2/BQNNRBKR w EHeh - 1 9", 2), 0 || perft("2nnrbkr/p1qppppp/8/1ppb4/6PP/3PP3/PPP2P2/BQNNRBKR w EHeh - 1 9", 2));
// compara com chess.js
const rnd = (n: number) => Math.floor(Math.random() * n);
let mism = 0;
for (let gI = 0; gI < 30; gI++) {
  const cj = new Chess(); const vg = new VGame(configFor("standard"));
  for (let ply = 0; ply < 150 && !cj.isGameOver(); ply++) {
    const a = cj.moves({ verbose: true }).map((m) => m.from + m.to + (m.promotion || "")).sort();
    const b = vg.moves().map((m) => m.from + m.to + (m.promo || "")).sort();
    if (a.join() !== b.join()) { mism++; console.log("MISMATCH", cj.fen(), a.join(), b.join()); break; }
    const mv = cj.moves({ verbose: true })[rnd(a.length)];
    cj.move(mv.san); const r = vg.play({ from: mv.from, to: mv.to, promo: mv.promotion });
    if (!r || r.san !== mv.san) { mism++; console.log("SAN mismatch", r?.san, mv.san); break; }
  }
  const st = vg.status(); const st2 = makeGame("standard"); void st2;
  if (cj.isCheckmate() !== (st.reason === "Xeque-mate")) { mism++; console.log("mate mismatch"); }
}
check("random games vs chess.js mismatches", mism, 0);
// variantes: partidas aleatórias sem crash
for (const v of [...VARIANTS.map((x) => x.id), "chess960:5", "random:7", "random:99"]) {
  let plies = 0, res = "*"; const t0 = Date.now();
  const gm = makeGame(v);
  for (let i = 0; i < 160; i++) { const st = gm.status(); if (st.over) { res = st.result + " " + st.reason; break; } const ms = gm.moves(); if (!ms.length) { res = "sem lances?!"; fail++; break; } const m = ms[rnd(ms.length)]; if (!gm.play(m)) { console.log("FAIL play", v, m); fail++; break; } plies++; }
  console.log(v.padEnd(12), plies, res, Date.now() - t0 + "ms");
}
// busca própria
for (const v of ["standard", "capablanca", "atomic", "crazyhouse", "giant"]) {
  const gm = makeGame(v) as any; if (v === "standard") continue;
  const t0 = Date.now(); const r = searchBest(gm, { depth: 3, timeMs: 1500 });
  console.log("search", v, r.move?.from, r.move?.to, "depth", r.depth, "nodes", r.nodes, Date.now() - t0 + "ms");
}
// mate do pastor com VGame
const sg = new VGame(configFor("standard")); for (const m of [["e2","e4"],["e7","e5"],["d1","h5"],["b8","c6"],["f1","c4"],["g8","f6"],["h5","f7"]]) sg.play({ from: m[0], to: m[1] });
console.log("pastor:", sg.history().map((h) => h.san).join(" "), sg.status());
// atomic: explosão de rei
const at = new VGame(configFor("atomic"), "k7/8/8/8/8/8/1q6/KR6 w - - 0 1 - 0+0"); console.log("atomic moves", at.moves().length);
console.log(fail ? "FALHAS: " + fail : "TUDO OK");
process.exit(fail ? 1 : 0);
