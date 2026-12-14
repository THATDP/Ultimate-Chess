// Fábrica de partidas: chess.js para o xadrez clássico, motor genérico para variantes.
import { Chess } from "chess.js";
import { VGame, type GameLike, type GMove, type GStatus, type HistItem, type Color } from "./vengine";
import { configFor } from "./variants";

export class ClassicGame implements GameLike {
  variantId = "standard";
  width = 8;
  height = 8;
  blocked: string[] = [];
  hazards: string[] = [];
  c: Chess;
  private startF: string;
  constructor(fen?: string) {
    this.c = fen ? new Chess(fen) : new Chess();
    this.startF = this.c.fen();
  }
  turn(): Color {
    return this.c.turn();
  }
  pieces() {
    const out: { sq: string; t: string; c: Color }[] = [];
    for (const row of this.c.board()) for (const p of row) if (p) out.push({ sq: p.square, t: p.type, c: p.color });
    return out;
  }
  pockets() {
    return null;
  }
  moves(): GMove[] {
    return this.c.moves({ verbose: true }).map((m) => ({
      from: m.from,
      to: m.to,
      promo: m.promotion,
      san: m.san,
      capture: m.isCapture(),
      castle: m.isKingsideCastle() || m.isQueensideCastle(),
      ep: m.isEnPassant(),
    }));
  }
  play(m: { from?: string; to: string; promo?: string }): GMove | null {
    try {
      const r = this.c.move({ from: m.from!, to: m.to, promotion: m.promo });
      return { from: r.from, to: r.to, promo: r.promotion, san: r.san, capture: r.isCapture(), castle: r.isKingsideCastle() || r.isQueensideCastle(), ep: r.isEnPassant() };
    } catch {
      return null;
    }
  }
  undo() {
    return !!this.c.undo();
  }
  fen() {
    return this.c.fen();
  }
  startFen() {
    return this.startF;
  }
  inCheck() {
    return this.c.inCheck();
  }
  history(): HistItem[] {
    return this.c.history({ verbose: true }).map((h) => ({ san: h.san, fen: h.after, from: h.from, to: h.to, capture: h.isCapture(), color: h.color }));
  }
  status(): GStatus {
    const c = this.c;
    if (c.isCheckmate()) return { over: true, result: c.turn() === "w" ? "0-1" : "1-0", reason: "Xeque-mate" };
    if (c.isStalemate()) return { over: true, result: "1/2-1/2", reason: "Afogamento" };
    if (c.isInsufficientMaterial()) return { over: true, result: "1/2-1/2", reason: "Material insuficiente" };
    if (c.isThreefoldRepetition()) return { over: true, result: "1/2-1/2", reason: "Tripla repetição" };
    if (c.isDraw()) return { over: true, result: "1/2-1/2", reason: "Regra dos 50 lances" };
    return { over: false, result: "*", reason: "" };
  }
  pgn(headers: Record<string, string> = {}) {
    const h: Record<string, string> = { Event: "Ultimate Chess", Site: "ultimate-chess", Date: new Date().toISOString().slice(0, 10).replace(/-/g, "."), ...headers };
    for (const [k, v] of Object.entries(h)) this.c.setHeader(k, String(v));
    return this.c.pgn();
  }
}

export function makeGame(variantId: string, fen?: string): GameLike {
  if (variantId === "standard") return new ClassicGame(fen);
  return new VGame(configFor(variantId), fen);
}

export function loadPgnGame(pgn: string): ClassicGame {
  const c = new Chess();
  c.loadPgn(pgn);
  const g = new ClassicGame();
  g.c = c;
  const hist = c.history({ verbose: true });
  (g as unknown as { startF: string }).startF = hist.length ? hist[0].before : c.fen();
  return g;
}
