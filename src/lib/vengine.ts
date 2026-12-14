// ULTIMATE CHESS — Motor genérico de variantes (tabuleiros W×H, regras modulares).
// Regras reais: movimentos legais, xeque, mate, rochada (padrão/960/Capablanca), en passant,
// promoção, drops (Crazyhouse), explosões (Atômico), captura obrigatória (Antixadrez) etc.

export type Color = "w" | "b";
export interface Piece {
  t: string;
  c: Color;
  pr?: boolean;
}
export interface VRules {
  wrap?: boolean;
  noCastle?: boolean;
  noDouble?: boolean;
  antichess?: boolean;
  atomic?: boolean;
  crazyhouse?: boolean;
  koth?: boolean;
  racing?: boolean;
  threeCheck?: boolean;
  extinction?: boolean;
  horde?: boolean;
  promoTo?: string;
}
export interface VConfig {
  id: string;
  name: string;
  w: number;
  h: number;
  setup: string; // parte de tabuleiro do FEN (rank mais alto primeiro)
  rules: VRules;
  blocked?: string[];
  hazards?: string[];
}
export interface VMove {
  from: number;
  to: number;
  promo?: string;
  drop?: string;
  castle?: { rf: number; k2: number; r2: number };
  ep?: boolean;
  cap?: boolean;
}
export interface VState {
  b: (Piece | null)[];
  turn: Color;
  cast: { w: number[]; b: number[] };
  ep: number;
  half: number;
  full: number;
  pock: { w: Record<string, number>; b: Record<string, number> };
  chk: { w: number; b: number };
}

export interface GMove {
  from?: string;
  to: string;
  promo?: string;
  drop?: string;
  san: string;
  capture: boolean;
  castle?: boolean;
  ep?: boolean;
}
export interface HistItem {
  san: string;
  fen: string;
  from?: string;
  to: string;
  capture: boolean;
  color: Color;
}
export interface GStatus {
  over: boolean;
  result: "1-0" | "0-1" | "1/2-1/2" | "*";
  reason: string;
}
export interface GameLike {
  variantId: string;
  width: number;
  height: number;
  blocked: string[];
  hazards: string[];
  turn(): Color;
  pieces(): { sq: string; t: string; c: Color }[];
  pockets(): { w: Record<string, number>; b: Record<string, number> } | null;
  moves(): GMove[];
  play(m: { from?: string; to: string; promo?: string; drop?: string }): GMove | null;
  undo(): boolean;
  fen(): string;
  startFen(): string;
  status(): GStatus;
  history(): HistItem[];
  inCheck(): boolean;
  pgn(headers?: Record<string, string>): string;
  checks?(): { w: number; b: number } | null;
}

const KN = [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]];
const KG = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
const DG = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
const OR = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const SLIDE: Record<string, number[][]> = { b: DG, r: OR, q: [...DG, ...OR], a: DG, c: OR };
const LEAP: Record<string, number[][]> = { n: KN, k: KG, a: KN, c: KN };

export const other = (c: Color): Color => (c === "w" ? "b" : "w");
export const sqName = (idx: number, W: number) => String.fromCharCode(97 + (idx % W)) + (Math.floor(idx / W) + 1);
export const parseSq = (n: string, W: number) => {
  const f = n.charCodeAt(0) - 97;
  const r = parseInt(n.slice(1), 10) - 1;
  return r * W + f;
};

export class Geo {
  W: number;
  H: number;
  blocked: boolean[];
  hazard: boolean[];
  wrap: boolean;
  constructor(public cfg: VConfig) {
    this.W = cfg.w;
    this.H = cfg.h;
    this.wrap = !!cfg.rules.wrap;
    this.blocked = new Array(cfg.w * cfg.h).fill(false);
    this.hazard = new Array(cfg.w * cfg.h).fill(false);
    (cfg.blocked || []).forEach((n) => (this.blocked[parseSq(n, cfg.w)] = true));
    (cfg.hazards || []).forEach((n) => (this.hazard[parseSq(n, cfg.w)] = true));
  }
  step(idx: number, df: number, dr: number): number {
    const W = this.W;
    const f = idx % W;
    const r = (idx - f) / W;
    const nr = r + dr;
    if (nr < 0 || nr >= this.H) return -1;
    let nf = f + df;
    if (nf < 0 || nf >= W) {
      if (!this.wrap) return -1;
      nf = (nf + W) % W;
    }
    const n = nr * W + nf;
    return this.blocked[n] ? -1 : n;
  }
}

const isRoyal = (cfg: VConfig) => !(cfg.rules.antichess || cfg.rules.extinction);

export function findKing(s: VState, c: Color): number {
  for (let i = 0; i < s.b.length; i++) {
    const p = s.b[i];
    if (p && p.t === "k" && p.c === c) return i;
  }
  return -1;
}

export function attacked(s: VState, sq: number, by: Color, g: Geo): boolean {
  const dir = by === "w" ? 1 : -1;
  for (const df of [-1, 1]) {
    const t = g.step(sq, df, -dir);
    if (t >= 0) {
      const p = s.b[t];
      if (p && p.c === by && p.t === "p") return true;
    }
  }
  for (const [df, dr] of KN) {
    const t = g.step(sq, df, dr);
    if (t >= 0) {
      const p = s.b[t];
      if (p && p.c === by && (p.t === "n" || p.t === "a" || p.t === "c")) return true;
    }
  }
  for (const [df, dr] of KG) {
    const t = g.step(sq, df, dr);
    if (t >= 0) {
      const p = s.b[t];
      if (p && p.c === by && p.t === "k") return true;
    }
  }
  const lim = Math.max(g.W, g.H);
  for (const [df, dr] of OR) {
    let cur = sq;
    for (let i = 0; i < lim; i++) {
      cur = g.step(cur, df, dr);
      if (cur < 0 || cur === sq) break;
      const p = s.b[cur];
      if (p) {
        if (p.c === by && (p.t === "r" || p.t === "q" || p.t === "c")) return true;
        break;
      }
    }
  }
  for (const [df, dr] of DG) {
    let cur = sq;
    for (let i = 0; i < lim; i++) {
      cur = g.step(cur, df, dr);
      if (cur < 0 || cur === sq) break;
      const p = s.b[cur];
      if (p) {
        if (p.c === by && (p.t === "b" || p.t === "q" || p.t === "a")) return true;
        break;
      }
    }
  }
  return false;
}

export function inCheck(s: VState, c: Color, cfg: VConfig, g: Geo): boolean {
  if (!isRoyal(cfg)) return false;
  const k = findKing(s, c);
  return k >= 0 && attacked(s, k, other(c), g);
}

function genPseudo(s: VState, cfg: VConfig, g: Geo): VMove[] {
  const out: VMove[] = [];
  const c = s.turn;
  const W = g.W;
  const H = g.H;
  const lim = Math.max(W, H);
  const R = cfg.rules;
  const promoList = R.promoTo || (R.antichess || R.extinction ? "qrbnk" : "qrbn");
  const N = W * H;
  for (let idx = 0; idx < N; idx++) {
    const p = s.b[idx];
    if (!p || p.c !== c) continue;
    const r = Math.floor(idx / W);
    if (p.t === "p") {
      const dir = c === "w" ? 1 : -1;
      const promoRank = c === "w" ? H - 1 : 0;
      const push = (to: number, cap: boolean, ep?: boolean) => {
        if (r + dir === promoRank) for (const pr of promoList) out.push({ from: idx, to, promo: pr, cap });
        else out.push({ from: idx, to, cap, ep });
      };
      const f1 = g.step(idx, 0, dir);
      if (f1 >= 0 && !s.b[f1]) {
        push(f1, false);
        const startOk = c === "w" ? r === 1 || (R.horde && r === 0) : r === H - 2;
        if (startOk && !R.noDouble) {
          const f2 = g.step(f1, 0, dir);
          if (f2 >= 0 && !s.b[f2]) out.push({ from: idx, to: f2 });
        }
      }
      for (const df of [-1, 1]) {
        const t = g.step(idx, df, dir);
        if (t < 0) continue;
        const tp = s.b[t];
        if (tp && tp.c !== c) push(t, true);
        else if (!tp && t === s.ep) push(t, true, true);
      }
      continue;
    }
    const leaps = LEAP[p.t];
    if (leaps) {
      for (const [df, dr] of leaps) {
        const t = g.step(idx, df, dr);
        if (t < 0) continue;
        const tp = s.b[t];
        if (!tp) out.push({ from: idx, to: t });
        else if (tp.c !== c && !(R.atomic && p.t === "k")) out.push({ from: idx, to: t, cap: true });
      }
    }
    const slides = SLIDE[p.t];
    if (slides) {
      for (const [df, dr] of slides) {
        let cur = idx;
        for (let i = 0; i < lim; i++) {
          cur = g.step(cur, df, dr);
          if (cur < 0 || cur === idx) break;
          const tp = s.b[cur];
          if (!tp) out.push({ from: idx, to: cur });
          else {
            if (tp.c !== c) out.push({ from: idx, to: cur, cap: true });
            break;
          }
        }
      }
    }
  }
  // Rochada
  if (!R.noCastle && !R.antichess && s.cast[c].length) {
    const br = c === "w" ? 0 : H - 1;
    let kf = -1;
    for (let f = 0; f < W; f++) {
      const p = s.b[br * W + f];
      if (p && p.t === "k" && p.c === c) kf = f;
    }
    if (kf >= 0) {
      const royal = isRoyal(cfg);
      const kIdx = br * W + kf;
      const inChk = royal && attacked(s, kIdx, other(c), g);
      if (!inChk) {
        for (const rf of s.cast[c]) {
          const rp = s.b[br * W + rf];
          if (!rp || rp.t !== "r" || rp.c !== c) continue;
          const kingside = rf > kf;
          const kd = kingside ? W - 2 : 2;
          const rd = kingside ? W - 3 : 3;
          const lo = Math.min(kf, kd, rf, rd);
          const hi = Math.max(kf, kd, rf, rd);
          let ok = true;
          for (let f = lo; f <= hi && ok; f++) {
            const i = br * W + f;
            if (g.blocked[i]) ok = false;
            else if (f !== kf && f !== rf && s.b[i]) ok = false;
            else if (g.hazard[i] && (f === kd || f === rd)) ok = false;
          }
          if (!ok) continue;
          if (royal) {
            const a = Math.min(kf, kd);
            const bb = Math.max(kf, kd);
            const test = s.b.slice();
            test[kIdx] = null;
            test[br * W + rf] = null;
            const ts = { ...s, b: test };
            for (let f = a; f <= bb && ok; f++) {
              if (f === kf) continue;
              if (attacked(ts, br * W + f, other(c), g)) ok = false;
            }
          }
          if (ok) out.push({ from: kIdx, to: kd === kf ? br * W + rf : br * W + kd, castle: { rf: br * W + rf, k2: br * W + kd, r2: br * W + rd } });
        }
      }
    }
  }
  // Drops
  if (R.crazyhouse) {
    const pk = s.pock[c];
    for (const t of Object.keys(pk)) {
      if (!pk[t]) continue;
      for (let i = 0; i < N; i++) {
        if (s.b[i] || g.blocked[i] || g.hazard[i]) continue;
        const rr = Math.floor(i / W);
        if (t === "p" && (rr === 0 || rr === H - 1)) continue;
        out.push({ from: -1, to: i, drop: t });
      }
    }
  }
  return out;
}

export function applyMove(s: VState, m: VMove, cfg: VConfig, g: Geo): VState {
  const W = g.W;
  const c = s.turn;
  const o = other(c);
  const R = cfg.rules;
  const nb = s.b.slice();
  const pock = { w: { ...s.pock.w }, b: { ...s.pock.b } };
  let captured: Piece | null = null;
  let moved: Piece | null = null;
  let ep = -1;
  if (m.drop) {
    nb[m.to] = { t: m.drop, c };
    pock[c][m.drop] = (pock[c][m.drop] || 1) - 1;
    moved = nb[m.to];
  } else if (m.castle) {
    const king = nb[m.from]!;
    const rook = nb[m.castle.rf]!;
    nb[m.from] = null;
    nb[m.castle.rf] = null;
    nb[m.castle.k2] = king;
    nb[m.castle.r2] = rook;
    moved = king;
  } else {
    const p = nb[m.from]!;
    moved = p;
    if (m.ep) {
      const capSq = m.to + (c === "w" ? -W : W);
      captured = nb[capSq];
      nb[capSq] = null;
    } else {
      captured = nb[m.to];
    }
    nb[m.from] = null;
    nb[m.to] = m.promo ? { t: m.promo, c, pr: !!R.crazyhouse } : p;
    if (p.t === "p" && Math.abs(m.to - m.from) === 2 * W) ep = (m.to + m.from) / 2;
  }
  if (captured && R.crazyhouse) {
    const key = captured.pr ? "p" : captured.t;
    pock[c][key] = (pock[c][key] || 0) + 1;
  }
  if (captured && R.atomic) {
    nb[m.to] = null;
    const tf = m.to % W;
    const tr = Math.floor(m.to / W);
    for (let df = -1; df <= 1; df++)
      for (let dr = -1; dr <= 1; dr++) {
        if (!df && !dr) continue;
        const nf = tf + df;
        const nr = tr + dr;
        if (nf < 0 || nf >= W || nr < 0 || nr >= g.H) continue;
        const i = nr * W + nf;
        const q = nb[i];
        if (q && q.t !== "p") nb[i] = null;
      }
  }
  if (!m.castle && g.hazard[m.to] && nb[m.to]) nb[m.to] = null;
  const cast = { w: s.cast.w.slice(), b: s.cast.b.slice() };
  if (moved && moved.t === "k") cast[c] = [];
  const clean = (col: Color) => {
    const br = col === "w" ? 0 : g.H - 1;
    cast[col] = cast[col].filter((f) => {
      const p = nb[br * W + f];
      return p && p.t === "r" && p.c === col;
    });
    if (!nb.some((p, i) => p && p.t === "k" && p.c === col && Math.floor(i / W) === br)) cast[col] = [];
  };
  clean("w");
  clean("b");
  const ns: VState = {
    b: nb,
    turn: o,
    cast,
    ep,
    half: (moved && moved.t === "p") || captured ? 0 : s.half + 1,
    full: s.full + (c === "b" ? 1 : 0),
    pock,
    chk: { ...s.chk },
  };
  if (R.threeCheck && inCheck(ns, o, cfg, g)) ns.chk[c] += 1;
  return ns;
}

function safe(ns: VState, c: Color, cfg: VConfig, g: Geo): boolean {
  const o = other(c);
  const R = cfg.rules;
  const mk = findKing(ns, c);
  if (R.atomic) {
    if (mk < 0) return false;
    const ok = findKing(ns, o);
    if (ok < 0) return true;
    const dist = Math.max(Math.abs((mk % g.W) - (ok % g.W)), Math.abs(Math.floor(mk / g.W) - Math.floor(ok / g.W)));
    if (dist <= 1) return true;
    return !attacked(ns, mk, o, g);
  }
  if (mk >= 0 && attacked(ns, mk, o, g)) return false;
  if (R.racing) {
    const ok = findKing(ns, o);
    if (ok >= 0 && attacked(ns, ok, c, g)) return false;
  }
  return true;
}

export function legalMoves(s: VState, cfg: VConfig, g: Geo): VMove[] {
  const ps = genPseudo(s, cfg, g);
  const R = cfg.rules;
  if (R.antichess) {
    const caps = ps.filter((m) => m.cap);
    return caps.length ? caps : ps;
  }
  if (!isRoyal(cfg)) return ps;
  const c = s.turn;
  const out: VMove[] = [];
  for (const m of ps) {
    if (g.hazard[m.to] && (m.castle || (m.from >= 0 && s.b[m.from]?.t === "k"))) continue;
    const ns = applyMove(s, m, cfg, g);
    if (safe(ns, c, cfg, g)) out.push(m);
  }
  return out;
}

export interface Terminal {
  winner: Color | "d";
  reason: string;
}

export function terminal(s: VState, cfg: VConfig, g: Geo, legalCount: number, extTypes?: { w: string[]; b: string[] }): Terminal | null {
  const R = cfg.rules;
  const me = s.turn;
  const op = other(me);
  const W = g.W;
  const H = g.H;
  if (R.atomic) {
    if (findKing(s, me) < 0) return { winner: op, reason: "Explosão do rei" };
    if (findKing(s, op) < 0) return { winner: me, reason: "Explosão do rei" };
  }
  if (R.koth) {
    const cx = [Math.floor((W - 1) / 2), Math.ceil((W - 1) / 2)];
    const cy = [Math.floor((H - 1) / 2), Math.ceil((H - 1) / 2)];
    for (const col of [op, me] as Color[]) {
      const k = findKing(s, col);
      if (k >= 0 && cx.includes(k % W) && cy.includes(Math.floor(k / W))) return { winner: col, reason: "Rei no centro" };
    }
  }
  if (R.threeCheck) {
    if (s.chk[op] >= 3) return { winner: op, reason: "Três xeques" };
    if (s.chk[me] >= 3) return { winner: me, reason: "Três xeques" };
  }
  if (R.racing) {
    const wk = findKing(s, "w");
    const bk = findKing(s, "b");
    const wr = wk >= 0 && Math.floor(wk / W) === H - 1;
    const br = bk >= 0 && Math.floor(bk / W) === H - 1;
    if (br && wr) return { winner: "d", reason: "Ambos os reis chegaram ao final" };
    if (br) return { winner: "b", reason: "Rei chegou à última fileira" };
    if (wr && me === "w") return { winner: "w", reason: "Rei chegou à última fileira" };
  }
  if (R.extinction && extTypes) {
    for (const col of ["w", "b"] as Color[]) {
      for (const t of extTypes[col]) {
        if (!s.b.some((p) => p && p.c === col && p.t === t)) return { winner: other(col), reason: `Extinção (${t.toUpperCase()})` };
      }
    }
  }
  if (R.horde && !s.b.some((p) => p && p.c === "w")) return { winner: "b", reason: "Horda aniquilada" };
  if (R.antichess) {
    const mine = s.b.some((p) => p && p.c === me);
    const theirs = s.b.some((p) => p && p.c === op);
    if (!theirs) return { winner: op, reason: "Perdeu todas as peças" };
    if (!mine) return { winner: me, reason: "Perdeu todas as peças" };
    if (legalCount === 0) return { winner: me, reason: "Sem lances (vitória no Antixadrez)" };
    return null;
  }
  if (legalCount === 0) {
    if (isRoyal(cfg) && inCheck(s, me, cfg, g)) return { winner: op, reason: "Xeque-mate" };
    return { winner: "d", reason: "Afogamento" };
  }
  return null;
}

// ---------- FEN ----------
export function parseBoard(setup: string, W: number, H: number): (Piece | null)[] {
  const b: (Piece | null)[] = new Array(W * H).fill(null);
  const rows = setup.split("/");
  rows.forEach((row, ri) => {
    const r = H - 1 - ri;
    let f = 0;
    for (let i = 0; i < row.length; i++) {
      const ch = row[i];
      if (/[0-9]/.test(ch)) {
        let num = ch;
        while (i + 1 < row.length && /[0-9]/.test(row[i + 1])) num += row[++i];
        f += parseInt(num, 10);
      } else if (ch === "~") {
        const p = b[r * W + f - 1];
        if (p) p.pr = true;
      } else {
        b[r * W + f] = { t: ch.toLowerCase(), c: ch === ch.toUpperCase() ? "w" : "b" };
        f++;
      }
    }
  });
  return b;
}

export function boardToString(b: (Piece | null)[], W: number, H: number): string {
  const rows: string[] = [];
  for (let r = H - 1; r >= 0; r--) {
    let s = "";
    let empty = 0;
    for (let f = 0; f < W; f++) {
      const p = b[r * W + f];
      if (!p) empty++;
      else {
        if (empty) s += empty;
        empty = 0;
        s += p.c === "w" ? p.t.toUpperCase() : p.t;
        if (p.pr) s += "~";
      }
    }
    if (empty) s += empty;
    rows.push(s);
  }
  return rows.join("/");
}

export function initialState(cfg: VConfig): VState {
  const b = parseBoard(cfg.setup, cfg.w, cfg.h);
  const cast = { w: [] as number[], b: [] as number[] };
  const R = cfg.rules;
  if (!R.noCastle && !R.antichess && !R.racing) {
    for (const c of ["w", "b"] as Color[]) {
      const br = c === "w" ? 0 : cfg.h - 1;
      let kf = -1;
      for (let f = 0; f < cfg.w; f++) {
        const p = b[br * cfg.w + f];
        if (p && p.t === "k" && p.c === c) kf = f;
      }
      if (kf < 0) continue;
      let left = -1;
      let right = -1;
      for (let f = 0; f < cfg.w; f++) {
        const p = b[br * cfg.w + f];
        if (p && p.t === "r" && p.c === c) {
          if (f < kf && left < 0) left = f;
          if (f > kf) right = f;
        }
      }
      if (left >= 0) cast[c].push(left);
      if (right >= 0) cast[c].push(right);
    }
  }
  return { b, turn: "w", cast, ep: -1, half: 0, full: 1, pock: { w: {}, b: {} }, chk: { w: 0, b: 0 } };
}

export function stateToFen(s: VState, cfg: VConfig): string {
  const W = cfg.w;
  const cs = (c: Color) => s.cast[c].map((f) => (c === "w" ? String.fromCharCode(65 + f) : String.fromCharCode(97 + f))).join("");
  const castle = cs("w") + cs("b") || "-";
  const pk = (c: Color) =>
    Object.entries(s.pock[c])
      .map(([t, n]) => (c === "w" ? t.toUpperCase() : t).repeat(Math.max(0, n)))
      .join("");
  const pocket = pk("w") + pk("b") || "-";
  return [boardToString(s.b, W, cfg.h), s.turn, castle, s.ep >= 0 ? sqName(s.ep, W) : "-", s.half, s.full, pocket, `${s.chk.w}+${s.chk.b}`].join(" ");
}

export function stateFromFen(fen: string, cfg: VConfig): VState {
  const parts = fen.trim().split(/\s+/);
  const b = parseBoard(parts[0], cfg.w, cfg.h);
  const cast = { w: [] as number[], b: [] as number[] };
  if (parts[2] && parts[2] !== "-") {
    for (const ch of parts[2]) {
      if (ch >= "A" && ch <= "Z") cast.w.push(ch.charCodeAt(0) - 65);
      else cast.b.push(ch.charCodeAt(0) - 97);
    }
  }
  const pock = { w: {} as Record<string, number>, b: {} as Record<string, number> };
  if (parts[6] && parts[6] !== "-") {
    for (const ch of parts[6]) {
      const c: Color = ch === ch.toUpperCase() ? "w" : "b";
      const t = ch.toLowerCase();
      pock[c][t] = (pock[c][t] || 0) + 1;
    }
  }
  const [cw, cb] = (parts[7] || "0+0").split("+").map((x) => parseInt(x, 10) || 0);
  return {
    b,
    turn: parts[1] === "b" ? "b" : "w",
    cast,
    ep: parts[3] && parts[3] !== "-" ? parseSq(parts[3], cfg.w) : -1,
    half: parseInt(parts[4] || "0", 10) || 0,
    full: parseInt(parts[5] || "1", 10) || 1,
    pock,
    chk: { w: cw, b: cb },
  };
}

// ---------- Chess960 ----------
export function chess960Back(n: number): string {
  const slots: (string | null)[] = new Array(8).fill(null);
  let x = ((n % 960) + 960) % 960;
  const b1 = x % 4;
  x = Math.floor(x / 4);
  slots[1 + b1 * 2] = "b";
  const b2 = x % 4;
  x = Math.floor(x / 4);
  slots[b2 * 2] = "b";
  const q = x % 6;
  x = Math.floor(x / 6);
  let free = slots.map((v, i) => (v ? -1 : i)).filter((i) => i >= 0);
  slots[free[q]] = "q";
  const table = [[0, 1], [0, 2], [0, 3], [0, 4], [1, 2], [1, 3], [1, 4], [2, 3], [2, 4], [3, 4]];
  free = slots.map((v, i) => (v ? -1 : i)).filter((i) => i >= 0);
  const [n1, n2] = table[x];
  slots[free[n1]] = "n";
  slots[free[n2]] = "n";
  free = slots.map((v, i) => (v ? -1 : i)).filter((i) => i >= 0);
  slots[free[0]] = "r";
  slots[free[1]] = "k";
  slots[free[2]] = "r";
  return slots.join("");
}

// ---------- VGame ----------
interface HEntry {
  san: string;
  move: VMove;
  prev: VState;
  state: VState;
  fen: string;
  from?: string;
  to: string;
  capture: boolean;
  color: Color;
}

export class VGame implements GameLike {
  cfg: VConfig;
  g: Geo;
  s: VState;
  hist: HEntry[] = [];
  start: string;
  extTypes: { w: string[]; b: string[] };
  variantId: string;
  private cache: { s: VState; moves: VMove[] } | null = null;
  constructor(cfg: VConfig, fen?: string) {
    this.cfg = cfg;
    this.variantId = cfg.id;
    this.g = new Geo(cfg);
    this.s = fen ? stateFromFen(fen, cfg) : initialState(cfg);
    this.start = stateToFen(this.s, cfg);
    const ext = { w: new Set<string>(), b: new Set<string>() };
    const init = parseBoard(cfg.setup, cfg.w, cfg.h);
    init.forEach((p) => p && ext[p.c].add(p.t));
    this.extTypes = { w: [...ext.w], b: [...ext.b] };
  }
  get width() {
    return this.cfg.w;
  }
  get height() {
    return this.cfg.h;
  }
  get blocked() {
    return this.cfg.blocked || [];
  }
  get hazards() {
    return this.cfg.hazards || [];
  }
  turn() {
    return this.s.turn;
  }
  pieces() {
    const out: { sq: string; t: string; c: Color }[] = [];
    this.s.b.forEach((p, i) => p && out.push({ sq: sqName(i, this.cfg.w), t: p.t, c: p.c }));
    return out;
  }
  pockets() {
    return this.cfg.rules.crazyhouse ? this.s.pock : null;
  }
  checks() {
    return this.cfg.rules.threeCheck ? this.s.chk : null;
  }
  legalInternal(): VMove[] {
    if (this.cache && this.cache.s === this.s) return this.cache.moves;
    const moves = legalMoves(this.s, this.cfg, this.g);
    this.cache = { s: this.s, moves };
    return moves;
  }
  private toG(m: VMove): GMove {
    const W = this.cfg.w;
    return {
      from: m.drop ? undefined : sqName(m.from, W),
      to: sqName(m.to, W),
      promo: m.promo,
      drop: m.drop,
      capture: !!m.cap,
      castle: !!m.castle,
      ep: m.ep,
      san: "",
    };
  }
  private sanOf(m: VMove, legal: VMove[]): string {
    const W = this.cfg.w;
    const L = (t: string) => t.toUpperCase();
    if (m.castle) return m.castle.rf > m.from ? "O-O" : "O-O-O";
    const dest = sqName(m.to, W);
    if (m.drop) return (m.drop === "p" ? "" : L(m.drop)) + "@" + dest;
    const p = this.s.b[m.from]!;
    let san = "";
    if (p.t === "p") {
      if (m.cap) san += sqName(m.from, W)[0] + "x";
    } else {
      san += L(p.t);
      const same = legal.filter((x) => x !== m && !x.drop && x.to === m.to && this.s.b[x.from]?.t === p.t && x.promo === m.promo);
      if (same.length) {
        const ff = m.from % W;
        const rr = Math.floor(m.from / W);
        const sameFile = same.some((x) => x.from % W === ff);
        const sameRank = same.some((x) => Math.floor(x.from / W) === rr);
        if (!sameFile) san += sqName(m.from, W)[0];
        else if (!sameRank) san += sqName(m.from, W).slice(1);
        else san += sqName(m.from, W);
      }
      if (m.cap) san += "x";
    }
    san += dest;
    if (m.promo) san += "=" + L(m.promo);
    return san;
  }
  moves(): GMove[] {
    return this.legalInternal().map((m) => this.toG(m));
  }
  play(mv: { from?: string; to: string; promo?: string; drop?: string }): GMove | null {
    const W = this.cfg.w;
    const to = parseSq(mv.to, W);
    const from = mv.from ? parseSq(mv.from, W) : -1;
    const lg = this.legalInternal();
    const m = lg.find((x) => x.to === to && (mv.drop ? x.drop === mv.drop : !x.drop && x.from === from) && (x.promo || "") === (mv.promo || ""));
    if (!m) return null;
    const san0 = this.sanOf(m, lg);
    const ns = applyMove(this.s, m, this.cfg, this.g);
    const nl = legalMoves(ns, this.cfg, this.g);
    const chk = inCheck(ns, ns.turn, this.cfg, this.g);
    let san = san0;
    if (chk) san += nl.length === 0 ? "#" : "+";
    this.hist.push({
      san,
      move: m,
      prev: this.s,
      state: ns,
      fen: stateToFen(ns, this.cfg),
      from: m.drop ? undefined : sqName(m.from, W),
      to: sqName(m.to, W),
      capture: !!m.cap,
      color: this.s.turn,
    });
    this.s = ns;
    this.cache = { s: ns, moves: nl };
    return { ...this.toG(m), san };
  }
  undo(): boolean {
    const e = this.hist.pop();
    if (!e) return false;
    this.s = e.prev;
    this.cache = null;
    return true;
  }
  fen() {
    return stateToFen(this.s, this.cfg);
  }
  startFen() {
    return this.start;
  }
  inCheck() {
    return inCheck(this.s, this.s.turn, this.cfg, this.g);
  }
  history(): HistItem[] {
    return this.hist.map((h) => ({ san: h.san, fen: h.fen, from: h.from, to: h.to, capture: h.capture, color: h.color }));
  }
  private key(fen: string) {
    return fen.split(" ").filter((_, i) => i < 4 || i === 6).join(" ");
  }
  status(): GStatus {
    const lg = this.legalInternal();
    const t = terminal(this.s, this.cfg, this.g, lg.length, this.extTypes);
    if (t) {
      if (t.winner === "d") return { over: true, result: "1/2-1/2", reason: t.reason };
      return { over: true, result: t.winner === "w" ? "1-0" : "0-1", reason: t.reason };
    }
    if (this.s.half >= 100) return { over: true, result: "1/2-1/2", reason: "Regra dos 50 lances" };
    const k = this.key(this.fen());
    let n = 1;
    for (const h of this.hist) if (this.key(h.fen) === k) n++;
    if (n >= 3 && this.hist.length) return { over: true, result: "1/2-1/2", reason: "Tripla repetição" };
    const R = this.cfg.rules;
    if (!R.antichess && !R.crazyhouse && !R.horde && !R.extinction && !R.racing && !R.threeCheck) {
      const ps = this.s.b.filter(Boolean) as Piece[];
      const heavy = ps.filter((p) => ["p", "r", "q", "a", "c"].includes(p.t)).length;
      const minors = ps.filter((p) => p.t === "n" || p.t === "b").length;
      if (!heavy && minors <= 1) return { over: true, result: "1/2-1/2", reason: "Material insuficiente" };
    }
    return { over: false, result: "*", reason: "" };
  }
  pgn(headers: Record<string, string> = {}): string {
    const h = { Event: "Ultimate Chess", Variant: this.cfg.name, Result: this.status().result, ...headers };
    let out = Object.entries(h).map(([k, v]) => `[${k} "${String(v).replace(/"/g, "'")}"]`).join("\n");
    out += `\n[FEN "${this.start}"]\n\n`;
    const turnStart = this.start.split(" ")[1] === "b";
    this.hist.forEach((e, i) => {
      const n = i + (turnStart ? 1 : 0);
      if (n % 2 === 0) out += `${Math.floor(n / 2) + 1}. `;
      else if (i === 0) out += "1... ";
      out += e.san + " ";
    });
    return out + this.status().result;
  }
}
