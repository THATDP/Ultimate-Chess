// Camada de motores: UCI real (Stockfish WASM em Web Worker), motor próprio e personalidades.
import { Chess } from "chess.js";
import { publicAsset } from "./deployment";
import { bookMove } from "./openings";
import { VGame } from "./vengine";
import { configFor } from "./variants";
import { searchBest } from "./vsearch";

export interface InfoLine {
  multipv: number;
  depth: number;
  cp?: number;
  mate?: number;
  pv: string[];
  nodes?: number;
  nps?: number;
}
export interface GoResult {
  best: string | null;
  lines: InfoLine[];
}
export interface GoOpts {
  depth?: number;
  movetime?: number;
  multipv?: number;
  onInfo?: (lines: InfoLine[]) => void;
}

export class UciEngine {
  private w: Worker;
  private listeners = new Set<(l: string) => void>();
  private queue: Promise<unknown> = Promise.resolve();
  ready: Promise<void>;
  name = "";
  constructor(public url: string) {
    this.w = new Worker(url);
    this.w.onmessage = (e) => {
      const line = typeof e.data === "string" ? e.data : String(e.data);
      this.listeners.forEach((f) => f(line));
    };
    this.w.onerror = () => {
      this.listeners.forEach((f) => f("__error__"));
    };
    this.ready = this.init();
  }
  private wait(pred: (l: string) => boolean, timeout = 30000): Promise<string> {
    return new Promise((resolve, reject) => {
      const t = setTimeout(() => {
        this.listeners.delete(fn);
        reject(new Error("Tempo esgotado aguardando o motor"));
      }, timeout);
      const fn = (l: string) => {
        if (l === "__error__") {
          clearTimeout(t);
          this.listeners.delete(fn);
          reject(new Error("Falha ao carregar o motor"));
        } else if (pred(l)) {
          clearTimeout(t);
          this.listeners.delete(fn);
          resolve(l);
        }
      };
      this.listeners.add(fn);
    });
  }
  send(c: string) {
    this.w.postMessage(c);
  }
  private async init() {
    const p = this.wait((l) => l === "uciok", 60000);
    this.send("uci");
    await p;
    await this.isReady();
  }
  async isReady() {
    const p = this.wait((l) => l === "readyok", 60000);
    this.send("isready");
    await p;
  }
  async setOption(name: string, value: string | number | boolean) {
    this.send(`setoption name ${name} value ${value}`);
  }
  async newGame() {
    await this.ready;
    this.send("ucinewgame");
    await this.isReady();
  }
  go(fen: string, o: GoOpts): Promise<GoResult> {
    const run = async (): Promise<GoResult> => {
      await this.ready;
      const lines = new Map<number, InfoLine>();
      const off = (fn: (l: string) => void) => this.listeners.delete(fn);
      return new Promise<GoResult>((resolve, reject) => {
        const timeout = setTimeout(() => {
          off(fn);
          this.send("stop");
          reject(new Error("Motor sem resposta"));
        }, (o.movetime || 0) + 120000);
        const fn = (l: string) => {
          if (l === "__error__") {
            clearTimeout(timeout);
            off(fn);
            reject(new Error("Falha no motor"));
          } else if (l.startsWith("info") && l.includes(" pv ")) {
            const t = l.split(/\s+/);
            const g = (k: string) => {
              const i = t.indexOf(k);
              return i >= 0 ? t[i + 1] : undefined;
            };
            const mp = parseInt(g("multipv") || "1", 10);
            const info: InfoLine = { multipv: mp, depth: parseInt(g("depth") || "0", 10), pv: t.slice(t.indexOf("pv") + 1) };
            const si = t.indexOf("score");
            if (si >= 0) {
              if (t[si + 1] === "cp") info.cp = parseInt(t[si + 2], 10);
              else if (t[si + 1] === "mate") info.mate = parseInt(t[si + 2], 10);
            }
            info.nodes = parseInt(g("nodes") || "0", 10);
            info.nps = parseInt(g("nps") || "0", 10);
            lines.set(mp, info);
            o.onInfo?.([...lines.values()].sort((a, b) => a.multipv - b.multipv));
          } else if (l.startsWith("bestmove")) {
            clearTimeout(timeout);
            off(fn);
            const bm = l.split(/\s+/)[1];
            resolve({ best: bm && bm !== "(none)" ? bm : null, lines: [...lines.values()].sort((a, b) => a.multipv - b.multipv) });
          }
        };
        this.listeners.add(fn);
        this.send(`setoption name MultiPV value ${o.multipv || 1}`);
        this.send(`position fen ${fen}`);
        if (o.movetime) this.send(`go movetime ${o.movetime}${o.depth ? ` depth ${o.depth}` : ""}`);
        else this.send(`go depth ${o.depth || 12}`);
      });
    };
    const p = this.queue.then(run, run);
    this.queue = p.catch(() => undefined);
    return p;
  }
  stop() {
    this.send("stop");
  }
  quit() {
    this.w.terminate();
  }
}

export interface EngineDef {
  id: string;
  name: string;
  kind: "uci" | "builtin";
  url?: string;
  desc: string;
  custom?: boolean;
}
export const BASE_ENGINES: EngineDef[] = [
  { id: "sf-lite", name: "Stockfish 17.1 Lite", kind: "uci", url: publicAsset("/engines/stockfish-17.1-lite-single-03e3232.js"), desc: "Stockfish 17.1 real (NNUE leve) em WebAssembly. Força profissional." },
  { id: "sf-asm", name: "Stockfish 17.1 ASM.js", kind: "uci", url: publicAsset("/engines/stockfish-17.1-asm-341ff22.js"), desc: "Build asm.js do Stockfish 17.1 (sem WebAssembly). Carrega mais devagar." },
  { id: "minimax", name: "Minimax Ultimate", kind: "builtin", desc: "Motor próprio alpha-beta (material + posição). Joga xadrez clássico e todas as variantes." },
];

const pool = new Map<string, UciEngine>();
export function getEngine(def: EngineDef, slot = "main"): UciEngine {
  const key = `${def.id}#${slot}`;
  let e = pool.get(key);
  if (!e) {
    if (!def.url) throw new Error("Motor sem URL");
    e = new UciEngine(def.url);
    e.name = def.name;
    pool.set(key, e);
  }
  return e;
}
export function disposeEngines() {
  pool.forEach((e) => e.quit());
  pool.clear();
}

// ---------- utilidades de avaliação ----------
export const lineCp = (l: InfoLine) => (l.mate !== undefined ? (l.mate > 0 ? 10000 - l.mate * 10 : -10000 - l.mate * 10) : l.cp ?? 0);
export const winPct = (cp: number) => 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1);
export const moveAccuracy = (before: number, after: number) => Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * (before - after)) - 3.1669));
export function classify(drop: number, isBest: boolean): "melhor" | "bom" | "imprecisão" | "erro" | "blunder" {
  if (isBest || drop < 2) return "melhor";
  if (drop < 6) return "bom";
  if (drop < 12) return "imprecisão";
  if (drop < 22) return "erro";
  return "blunder";
}
export function fmtScore(cp?: number, mate?: number): string {
  if (mate !== undefined) return `#${mate}`;
  if (cp === undefined) return "—";
  return (cp >= 0 ? "+" : "") + (cp / 100).toFixed(2);
}
export function uciToSan(fen: string, uci: string): string {
  try {
    const c = new Chess(fen);
    const r = c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
    return r.san;
  } catch {
    return uci;
  }
}
export function pvToSan(fen: string, pv: string[], max = 8): string[] {
  const c = new Chess(fen);
  const out: string[] = [];
  for (const u of pv.slice(0, max)) {
    try {
      out.push(c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }).san);
    } catch {
      break;
    }
  }
  return out;
}

// ---------- Personalidades ----------
export interface Persona {
  id: string;
  name: string;
  avatar: string;
  desc: string;
  engineId: string;
  elo: number; // força aproximada
  movetime: number; // ms
  depth?: number;
  aggression: number; // 0..1  (captura/xeque)
  trades: number; // -1 evita trocas .. +1 busca trocas
  risk: number; // 0..1 tolerância a perder avaliação por jogadas "interessantes"
  randomness: number; // 0..1 imprevisibilidade
  center: number; // 0..1 preferência por centro/desenvolvimento
  book: number; // 0..1 uso de livro de aberturas
  bookPlies: number;
  endgameBoost?: number; // +elo em finais
  custom?: boolean;
  color?: string;
}

export const PERSONAS: Persona[] = [
  { id: "iniciante", name: "Bia, a Iniciante", avatar: "🐣", desc: "Acabou de aprender. Esquece peças penduradas e joga rápido.", engineId: "sf-lite", elo: 400, movetime: 80, depth: 1, aggression: 0.3, trades: 0, risk: 1, randomness: 1, center: 0.1, book: 0, bookPlies: 0, color: "#fde68a" },
  { id: "casual", name: "Caio, o Casual", avatar: "☕", desc: "Joga por diversão, comete erros ocasionais.", engineId: "sf-lite", elo: 1100, movetime: 200, depth: 4, aggression: 0.4, trades: 0.1, risk: 0.8, randomness: 0.7, center: 0.4, book: 0.2, bookPlies: 6, color: "#a7f3d0" },
  { id: "estrategica", name: "Helena, a Estrategista", avatar: "🧭", desc: "Pensa em planos longos, estruturas e casas fracas.", engineId: "sf-lite", elo: 1900, movetime: 700, aggression: 0.2, trades: 0.2, risk: 0.2, randomness: 0.2, center: 0.8, book: 0.7, bookPlies: 10, color: "#bae6fd" },
  { id: "agressiva", name: "Valkíria, a Agressiva", avatar: "🔥", desc: "Prefere capturas e xeques; aceita pequenos riscos pelo ataque.", engineId: "sf-lite", elo: 2000, movetime: 600, aggression: 1, trades: -0.3, risk: 0.65, randomness: 0.35, center: 0.4, book: 0.5, bookPlies: 8, color: "#fca5a5" },
  { id: "defensiva", name: "Bastião, o Defensor", avatar: "🛡️", desc: "Segurança primeiro: evita complicações e aceita trocas.", engineId: "sf-lite", elo: 2000, movetime: 600, aggression: 0, trades: 0.6, risk: 0.05, randomness: 0.15, center: 0.5, book: 0.6, bookPlies: 8, color: "#c7d2fe" },
  { id: "tatica", name: "Mirage, a Tática", avatar: "⚡", desc: "Procura combinações; calcula fundo quando há capturas ou xeques.", engineId: "sf-lite", elo: 2300, movetime: 900, aggression: 0.8, trades: -0.1, risk: 0.3, randomness: 0.2, center: 0.2, book: 0.4, bookPlies: 6, color: "#fcd34d" },
  { id: "posicional", name: "Petrov, o Posicional", avatar: "♟️", desc: "Controla o centro, melhora peças e vence devagar.", engineId: "sf-lite", elo: 2200, movetime: 800, aggression: 0.1, trades: 0.3, risk: 0.1, randomness: 0.1, center: 1, book: 0.8, bookPlies: 12, color: "#d9f99d" },
  { id: "imprevisivel", name: "Loki, o Imprevisível", avatar: "🎭", desc: "Escolhe entre vários lances bons — nunca joga igual duas vezes.", engineId: "sf-lite", elo: 2100, movetime: 500, aggression: 0.5, trades: 0, risk: 0.9, randomness: 1, center: 0.3, book: 0.6, bookPlies: 10, color: "#f0abfc" },
  { id: "aberturas", name: "Prof. Teórico", avatar: "📖", desc: "Especialista em aberturas: segue a teoria por até 16 lances.", engineId: "sf-lite", elo: 2100, movetime: 600, aggression: 0.3, trades: 0, risk: 0.15, randomness: 0.2, center: 0.7, book: 1, bookPlies: 16, color: "#fdba74" },
  { id: "finais", name: "Capablanca Jr., dos Finais", avatar: "♔", desc: "Fraco no meio-jogo, impecável nos finais (força sobe com poucas peças).", engineId: "sf-lite", elo: 1800, movetime: 700, aggression: 0, trades: 0.8, risk: 0.1, randomness: 0.15, center: 0.3, book: 0.3, bookPlies: 6, endgameBoost: 1100, color: "#99f6e4" },
  { id: "mestre", name: "Magnus Bot, o Mestre", avatar: "👑", desc: "Stockfish em força quase total, sem frescuras.", engineId: "sf-lite", elo: 3000, movetime: 1500, aggression: 0.3, trades: 0, risk: 0, randomness: 0, center: 0.5, book: 0.9, bookPlies: 14, color: "#fde047" },
  { id: "experimental", name: "Axion, o Experimental", avatar: "🧪", desc: "Motor próprio Minimax: um adversário diferente, ótimo para comparar.", engineId: "minimax", elo: 1500, movetime: 1200, depth: 3, aggression: 0.5, trades: 0, risk: 0.4, randomness: 0.4, center: 0.5, book: 0.3, bookPlies: 6, color: "#67e8f9" },
];

const PV: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

export function fenToV(fen: string): string {
  const p = fen.split(" ");
  const c = p[2] === "-" ? "-" : p[2].replace("K", "H").replace("Q", "A").replace("k", "h").replace("q", "a");
  return `${p[0]} ${p[1]} ${c} ${p[3]} ${p[4]} ${p[5]} - 0+0`;
}

export const tick = (ms = 20) => new Promise<void>((r) => setTimeout(r, ms));

function candidateBonus(fen: string, uci: string, pr: Persona): number {
  const c = new Chess(fen);
  let m;
  try {
    m = c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
  } catch {
    return 0;
  }
  let b = 0;
  const check = m.san.includes("+") || m.san.includes("#");
  if (m.isCapture()) {
    b += pr.aggression * 35 - (1 - pr.aggression) * 5;
    const val = PV[m.captured || "p"];
    if (val >= 3 && PV[m.piece] >= 3) b += pr.trades * 30; // troca de peças
  }
  if (check) b += pr.aggression * 45;
  if (m.piece === "p" && ["d", "e", "c", "f"].includes(m.to[0]) && ["4", "5", "3", "6"].includes(m.to[1])) b += pr.center * 18;
  if ((m.piece === "n" || m.piece === "b") && (m.from[1] === "1" || m.from[1] === "8")) b += pr.center * 22;
  if (m.piece === "k" && m.san.startsWith("O")) b += 15 * (1 - pr.aggression);
  if (!m.isCapture() && pr.aggression < 0.15) b += 8; // defensivo: jogo tranquilo
  if (pr.aggression < 0.2) {
    const back = m.color === "w" ? parseInt(m.to[1], 10) < parseInt(m.from[1], 10) : parseInt(m.to[1], 10) > parseInt(m.from[1], 10);
    if (back) b += 10; // retirada
  }
  return b;
}

function piecesCount(fen: string) {
  return fen.split(" ")[0].replace(/[^a-zA-Z]/g, "").length;
}

export interface MoveChoice {
  uci: string;
  san?: string;
  source: "livro" | "motor" | "minimax";
  depth?: number;
  cp?: number;
  mate?: number;
  info?: string;
}

/** Escolhe um lance para a personalidade, usando o motor real e o estilo configurado. */
export async function chooseMove(fen: string, pr: Persona, historySan: string[], engines: EngineDef[], slot = "main"): Promise<MoveChoice | null> {
  const chess = new Chess(fen);
  if (chess.isGameOver()) return null;
  // livro de aberturas
  if (pr.book > 0 && historySan.length < pr.bookPlies && Math.random() < pr.book) {
    const bm = bookMove(historySan);
    if (bm) {
      try {
        const m = chess.move(bm);
        return { uci: m.from + m.to + (m.promotion || ""), san: m.san, source: "livro", info: "Lance de livro" };
      } catch {
        /* segue para o motor */
      }
    }
  }
  const def = engines.find((e) => e.id === pr.engineId) || BASE_ENGINES[0];
  const endgame = piecesCount(fen) <= 14;
  let elo = pr.elo;
  if (pr.endgameBoost) elo = endgame ? Math.min(3190, pr.elo + pr.endgameBoost) : Math.max(900, pr.elo - 500);
  if (def.kind === "builtin") {
    await tick(30);
    const vg = new VGame(configFor("standard"), fenToV(fen));
    const depth = pr.depth ?? Math.max(2, Math.min(4, Math.round(elo / 900)));
    const r = searchBest(vg, { depth, timeMs: pr.movetime, noise: pr.randomness * 60, aggression: pr.aggression });
    if (!r.move) return null;
    const uci = r.move.from! + r.move.to + (r.move.promo || "");
    return { uci, source: "minimax", depth: r.depth, cp: Math.round(r.score), info: `Minimax prof. ${r.depth}` };
  }
  const eng = getEngine(def, slot);
  await eng.ready;
  const k = pr.randomness > 0.05 || pr.aggression > 0.05 || pr.risk > 0.05 ? 5 : 1;
  if (elo >= 3000) await eng.setOption("UCI_LimitStrength", false);
  else {
    await eng.setOption("UCI_LimitStrength", true);
    await eng.setOption("UCI_Elo", Math.max(1320, Math.min(3190, elo)));
  }
  await eng.setOption("Skill Level", elo < 1000 ? 0 : elo < 1320 ? 5 : 20);
  const res = await eng.go(fen, { movetime: pr.movetime, depth: pr.depth, multipv: k });
  const lines = res.lines.filter((l) => l.pv.length);
  if (!lines.length) return res.best ? { uci: res.best, source: "motor" } : null;
  const best = lineCp(lines[0]);
  const window = 12 + pr.risk * 220;
  const cands = lines.filter((l) => best - lineCp(l) <= window || (l.mate !== undefined && l.mate > 0));
  const temp = 6 + pr.randomness * 90;
  const weights = cands.map((l) => Math.exp((lineCp(l) + candidateBonus(fen, l.pv[0], pr) - best) / temp));
  let tot = weights.reduce((a, b) => a + b, 0);
  let r = Math.random() * tot;
  let pick = cands[0];
  for (let i = 0; i < cands.length; i++) {
    r -= weights[i];
    if (r <= 0) {
      pick = cands[i];
      break;
    }
  }
  tot = 0;
  return { uci: pick.pv[0], source: "motor", depth: pick.depth, cp: pick.cp, mate: pick.mate, info: `Prof. ${pick.depth} · ${fmtScore(pick.cp, pick.mate)}` };
}

/** Lance do motor próprio para qualquer variante. level 1..5 */
export async function variantMove(game: VGame, level: number) {
  await tick(40);
  const depth = [1, 2, 2, 3, 4][level - 1] ?? 2;
  const timeMs = [150, 400, 800, 1500, 2500][level - 1] ?? 800;
  const noise = [120, 50, 20, 6, 0][level - 1] ?? 20;
  return searchBest(game, { depth, timeMs, noise });
}
