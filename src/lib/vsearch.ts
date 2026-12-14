// Motor próprio "Minimax Ultimate": busca alpha-beta com aprofundamento iterativo para todas as variantes.
import { VGame, legalMoves, applyMove, terminal, other, type VMove, type VState, type GMove, sqName } from "./vengine";

const VAL: Record<string, number> = { p: 100, n: 320, b: 330, r: 500, q: 900, a: 800, c: 850, k: 0 };
const MATE = 100000;

export interface SearchOpts {
  depth: number;
  timeMs: number;
  noise?: number; // ruído em centipeões (força reduzida / imprevisibilidade)
  aggression?: number; // bônus por capturas/xeques (0–1)
}
export interface SearchResult {
  move: GMove | null;
  score: number;
  depth: number;
  nodes: number;
}

export function searchBest(game: VGame, opts: SearchOpts): SearchResult {
  const { cfg, g } = game;
  const W = cfg.w;
  const H = cfg.h;
  const R = cfg.rules;
  const start = Date.now();
  let nodes = 0;
  let stop = false;
  const me = game.s.turn;

  const evalState = (s: VState): number => {
    let sc = 0;
    for (let i = 0; i < s.b.length; i++) {
      const p = s.b[i];
      if (!p) continue;
      const f = i % W;
      const r = Math.floor(i / W);
      let v = p.t === "k" ? (R.antichess || R.extinction ? 300 : 0) : VAL[p.t] ?? 300;
      const cd = Math.min(f, W - 1 - f) + Math.min(r, H - 1 - r);
      if (p.t === "p") {
        const prog = p.c === "w" ? r : H - 1 - r;
        v += prog * 6;
      } else if (p.t !== "k" && p.t !== "r") v += cd * 4;
      else if (p.t === "k" && !R.racing) v += R.koth ? cd * 8 : 0;
      if (R.racing && p.t === "k") v += (p.c === "w" ? r : H - 1 - r) * 60;
      sc += p.c === "w" ? v : -v;
    }
    if (R.crazyhouse) {
      for (const [t, n] of Object.entries(s.pock.w)) sc += (VAL[t] || 0) * 0.8 * n;
      for (const [t, n] of Object.entries(s.pock.b)) sc -= (VAL[t] || 0) * 0.8 * n;
    }
    if (R.threeCheck) sc += (s.chk.w - s.chk.b) * 150;
    if (R.antichess) sc = -sc;
    return s.turn === "w" ? sc : -sc;
  };

  const order = (s: VState, moves: VMove[]) => {
    const score = (m: VMove) => {
      let v = 0;
      if (m.cap) {
        const t = s.b[m.to];
        const a = m.drop ? null : s.b[m.from];
        v += 1000 + (t ? VAL[t.t] ?? 0 : 100) * 10 - (a ? (VAL[a.t] ?? 0) : 0) / 10;
      }
      if (m.promo) v += 800;
      if (m.drop) v += 20;
      return v;
    };
    return moves.map((m) => ({ m, s: score(m) })).sort((a, b) => b.s - a.s).map((x) => x.m);
  };

  const negamax = (s: VState, depth: number, alpha: number, beta: number, ply: number): number => {
    nodes++;
    if ((nodes & 511) === 0 && Date.now() - start > opts.timeMs) stop = true;
    if (stop) return 0;
    const moves = legalMoves(s, cfg, g);
    const t = terminal(s, cfg, g, moves.length, game.extTypes);
    if (t) {
      if (t.winner === "d") return 0;
      return t.winner === s.turn ? MATE - ply : -(MATE - ply);
    }
    if (s.half >= 100) return 0;
    if (depth <= 0) return quiesce(s, alpha, beta, 0);
    let best = -Infinity;
    for (const m of order(s, moves)) {
      const ns = applyMove(s, m, cfg, g);
      const v = -negamax(ns, depth - 1, -beta, -alpha, ply + 1);
      if (stop) return 0;
      if (v > best) best = v;
      if (best > alpha) alpha = best;
      if (alpha >= beta) break;
    }
    return best;
  };

  const quiesce = (s: VState, alpha: number, beta: number, qd: number): number => {
    nodes++;
    const stand = evalState(s);
    if (qd >= 3 || R.antichess || R.crazyhouse) return stand;
    if (stand >= beta) return stand;
    if (stand > alpha) alpha = stand;
    const moves = legalMoves(s, cfg, g).filter((m) => m.cap || m.promo);
    let best = stand;
    for (const m of order(s, moves)) {
      const ns = applyMove(s, m, cfg, g);
      const v = -quiesce(ns, -beta, -alpha, qd + 1);
      if (v > best) best = v;
      if (best > alpha) alpha = best;
      if (alpha >= beta) break;
    }
    return best;
  };

  const rootMoves = order(game.s, legalMoves(game.s, cfg, g));
  if (!rootMoves.length) return { move: null, score: 0, depth: 0, nodes: 0 };
  let bestMove = rootMoves[0];
  let bestScore = 0;
  let doneDepth = 0;
  let scored: { m: VMove; v: number }[] = rootMoves.map((m) => ({ m, v: 0 }));
  for (let d = 1; d <= opts.depth; d++) {
    const cur: { m: VMove; v: number }[] = [];
    let alpha = -Infinity;
    for (const m of scored.map((x) => x.m)) {
      const ns = applyMove(game.s, m, cfg, g);
      let v = -negamax(ns, d - 1, -Infinity, Infinity, 1);
      if (stop) break;
      if (opts.aggression && (m.cap || m.promo)) v += opts.aggression * 60;
      if (opts.noise) v += (Math.random() - 0.5) * opts.noise * 2;
      cur.push({ m, v });
      if (v > alpha) alpha = v;
    }
    if (stop) {
      // mantém resultados parciais apenas se já superaram o melhor anterior
      break;
    }
    cur.sort((a, b) => b.v - a.v);
    scored = cur;
    bestMove = cur[0].m;
    bestScore = cur[0].v;
    doneDepth = d;
    if (Math.abs(bestScore) > MATE - 100) break;
    if (Date.now() - start > opts.timeMs * 0.6) break;
  }
  void me;
  void other;
  const W2 = cfg.w;
  const move: GMove = {
    from: bestMove.drop ? undefined : sqName(bestMove.from, W2),
    to: sqName(bestMove.to, W2),
    promo: bestMove.promo,
    drop: bestMove.drop,
    capture: !!bestMove.cap,
    san: "",
  };
  return { move, score: bestScore, depth: doneDepth, nodes };
}
