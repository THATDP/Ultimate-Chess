import { db } from "@/db";
import { games, players, viewers, chat, type MoveRec } from "@/db/schema";
import { eq, and, desc, gt } from "drizzle-orm";
import { canAccessGame, newGameCode } from "@/lib/game-access";
import { makeGame } from "@/lib/game";
import { configFor } from "@/lib/variants";

export type GameRow = typeof games.$inferSelect;

export const newCode = newGameCode;

export function validVariant(v: string): boolean {
  try {
    if (v === "standard") return true;
    const cfg = configFor(v);
    if (v.length > 900) return false;
    makeGame(v);
    return cfg.w <= 16 && cfg.h <= 16;
  } catch {
    return false;
  }
}

export function rebuild(row: { variant: string; startFen: string; moves: MoveRec[] }) {
  const g = makeGame(row.variant, row.startFen);
  for (const m of row.moves) g.play({ from: m.from, to: m.to, promo: m.promo, drop: m.drop });
  return g;
}

export function startFenFor(variant: string): string {
  return makeGame(variant).fen();
}

export function remaining(row: GameRow, now = Date.now()) {
  let w = row.whiteMs;
  let b = row.blackMs;
  if (row.timeBase > 0 && row.status === "active" && row.moves.length >= 2) {
    const el = now - row.lastMoveAt;
    if (row.fen.split(" ")[1] === "b" || row.fen.split(/\s+/)[1] === "b") b -= el;
    else w -= el;
  }
  return { w, b };
}

async function playerBrief(id: number | null) {
  if (!id) return null;
  const r = await db.select({ id: players.id, name: players.name, elo: players.elo, guest: players.guest }).from(players).where(eq(players.id, id)).limit(1);
  return r[0] ?? null;
}

export async function finishGame(row: GameRow, result: string, reason: string): Promise<GameRow> {
  if (row.status === "finished") return row;
  const upd = await db.update(games).set({ status: "finished", result, reason, drawOffer: null }).where(and(eq(games.id, row.id), eq(games.status, "active"))).returning();
  const g = upd[0];
  if (!g) {
    const cur = await db.select().from(games).where(eq(games.id, row.id)).limit(1);
    return cur[0] ?? row;
  }
  if (g.whiteId && g.blackId && g.whiteId !== g.blackId) {
    const [w, b] = await Promise.all([db.select().from(players).where(eq(players.id, g.whiteId)).limit(1), db.select().from(players).where(eq(players.id, g.blackId)).limit(1)]);
    if (w[0] && b[0]) {
      const sw = result === "1-0" ? 1 : result === "0-1" ? 0 : 0.5;
      const ew = 1 / (1 + Math.pow(10, (b[0].elo - w[0].elo) / 400));
      const K = 32;
      const dw = g.rated ? Math.round(K * (sw - ew)) : 0;
      await db.update(players).set({ elo: w[0].elo + dw, wins: w[0].wins + (sw === 1 ? 1 : 0), losses: w[0].losses + (sw === 0 ? 1 : 0), draws: w[0].draws + (sw === 0.5 ? 1 : 0), xp: w[0].xp + (sw === 1 ? 30 : sw === 0.5 ? 15 : 8) }).where(eq(players.id, w[0].id));
      await db.update(players).set({ elo: b[0].elo - dw, wins: b[0].wins + (sw === 0 ? 1 : 0), losses: b[0].losses + (sw === 1 ? 1 : 0), draws: b[0].draws + (sw === 0.5 ? 1 : 0), xp: b[0].xp + (sw === 0 ? 30 : sw === 0.5 ? 15 : 8) }).where(eq(players.id, b[0].id));
    }
  }
  if (g.tournamentId) {
    const t = await import("./tournament");
    await t.onGameFinished(g);
  }
  return g;
}

/** Atualiza (e finaliza, se necessário, por tempo) e monta a visão da partida. */
export async function viewGame(code: string, meId: number | null, vkey: string) {
  let rows = await db.select().from(games).where(eq(games.code, code)).limit(1);
  let row = rows[0];
  if (!row) return null;
  if (!canAccessGame({
    isPublic: row.isPublic,
    creatorId: row.creatorId,
    whiteId: row.whiteId,
    blackId: row.blackId,
    inviteeId: row.inviteeId,
  }, meId)) return null;
  const now = Date.now();
  if (row.status === "active" && row.timeBase > 0) {
    const rem = remaining(row, now);
    if (rem.w <= 0) row = await finishGame(row, "0-1", "Tempo esgotado (Brancas)");
    else if (rem.b <= 0) row = await finishGame(row, "1-0", "Tempo esgotado (Pretas)");
  }
  rows = [row];
  if (vkey) {
    await db.insert(viewers).values({ code, vkey, ts: now }).onConflictDoUpdate({ target: [viewers.code, viewers.vkey], set: { ts: now } });
  }
  const vs = await db.select().from(viewers).where(and(eq(viewers.code, code), gt(viewers.ts, now - 8000)));
  const [white, black] = await Promise.all([playerBrief(row.whiteId), playerBrief(row.blackId)]);
  const msgs = await db.select().from(chat).where(eq(chat.scope, `game:${code}`)).orderBy(desc(chat.id)).limit(60);
  const rem = remaining(row, now);
  const spectators = vs.filter((v) => v.vkey !== `p${row.whiteId}` && v.vkey !== `p${row.blackId}`).length;
  return {
    code: row.code,
    variant: row.variant,
    fen: row.fen,
    startFen: row.startFen,
    moves: row.moves,
    status: row.status,
    result: row.result,
    reason: row.reason,
    white,
    black,
    me: meId && row.whiteId === meId ? "w" : meId && row.blackId === meId ? "b" : null,
    whiteMs: Math.max(0, rem.w),
    blackMs: Math.max(0, rem.b),
    timeBase: row.timeBase,
    inc: row.inc,
    drawOffer: row.drawOffer,
    rated: row.rated,
    isPublic: row.isPublic,
    inviteeId: row.inviteeId,
    creatorId: row.creatorId,
    tournamentId: row.tournamentId,
    spectators: Math.max(0, spectators),
    watching: vs.length,
    chat: msgs.reverse().map((m) => ({ id: m.id, name: m.name, text: m.text, at: m.createdAt })),
    now,
  };
}

export async function applyServerMove(row: GameRow, color: "w" | "b", mv: { from?: string; to: string; promo?: string; drop?: string }) {
  const g = rebuild(row);
  if (g.turn() !== color) return { error: "Não é a sua vez." };
  const played = g.play(mv);
  if (!played) return { error: "Lance ilegal." };
  const now = Date.now();
  let whiteMs = row.whiteMs;
  let blackMs = row.blackMs;
  if (row.timeBase > 0) {
    if (row.moves.length >= 2) {
      const el = now - row.lastMoveAt;
      if (color === "w") whiteMs = whiteMs - el;
      else blackMs = blackMs - el;
      if ((color === "w" ? whiteMs : blackMs) <= 0) {
        const f = await finishGame(row, color === "w" ? "0-1" : "1-0", "Tempo esgotado");
        return { game: f, timeout: true };
      }
    }
    if (color === "w") whiteMs += row.inc;
    else blackMs += row.inc;
  }
  const rec: MoveRec = { san: played.san, from: played.from, to: played.to, promo: played.promo, drop: played.drop, fen: g.fen() };
  const moves = [...row.moves, rec];
  const upd = await db
    .update(games)
    .set({ moves, fen: g.fen(), whiteMs, blackMs, lastMoveAt: now, drawOffer: null })
    .where(and(eq(games.id, row.id), eq(games.status, "active"), eq(games.fen, row.fen)))
    .returning();
  if (!upd[0]) return { error: "A posição mudou. Tente novamente." };
  const st = g.status();
  if (st.over) await finishGame(upd[0], st.result, st.reason);
  return { ok: true };
}
