import { db } from "@/db";
import { games, players, viewers, chat, type MoveRec } from "@/db/schema";
import { eq, and, desc, gt, inArray, sql } from "drizzle-orm";
import { canAccessGame, newGameCode } from "@/lib/game-access";
import { makeGame } from "@/lib/game";
import { configFor } from "@/lib/variants";
import { advanceClock, isUnjoinedRoomExpired, remainingClock } from "@/lib/game-lifecycle";

export type GameRow = typeof games.$inferSelect;

export const newCode = newGameCode;

export async function expireWaitingRooms() {
  await db.execute(sql`select public.expire_unjoined_games()`);
}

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
  return remainingClock({
    status: row.status,
    timeBase: row.timeBase,
    fen: row.fen,
    whiteMs: row.whiteMs,
    blackMs: row.blackMs,
    lastMoveAt: row.lastMoveAt,
  }, now);
}

export async function finishGame(row: GameRow, result: string, reason: string): Promise<GameRow> {
  if (row.status === "finished") return row;
  const completion = await db.execute(sql`
    select public.finish_game(
      ${row.id}::integer,
      ${row.revision}::integer,
      ${result}::text,
      ${reason}::text
    ) as changed
  `);
  if (completion.rows[0]?.changed !== true) {
    const current = await db.select().from(games).where(eq(games.id, row.id)).limit(1);
    return current[0] ?? row;
  }

  const finished: GameRow = {
    ...row,
    status: "finished",
    result,
    reason,
    ...(reason.startsWith("Tempo esgotado") && result === "0-1" ? { whiteMs: 0 } : {}),
    ...(reason.startsWith("Tempo esgotado") && result === "1-0" ? { blackMs: 0 } : {}),
    drawOffer: null,
    revision: row.revision + 1,
  };
  if (finished.tournamentId) {
    const tournament = await import("./tournament");
    await tournament.onGameFinished(finished);
  }
  return finished;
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
  if (isUnjoinedRoomExpired(row, now)) {
    await expireWaitingRooms();
    rows = await db.select().from(games).where(eq(games.code, code)).limit(1);
    row = rows[0];
    if (!row) return null;
  }
  if (row.status === "active" && row.timeBase > 0) {
    const rem = remaining(row, now);
    if (rem.w <= 0) row = await finishGame(row, "0-1", "Tempo esgotado (Brancas)");
    else if (rem.b <= 0) row = await finishGame(row, "1-0", "Tempo esgotado (Pretas)");
  }
  rows = [row];
  if (vkey) {
    await db.insert(viewers).values({ code, vkey, ts: now }).onConflictDoUpdate({ target: [viewers.code, viewers.vkey], set: { ts: now } });
  }
  const [vs, profiles, msgs] = await Promise.all([
    db.select({ vkey: viewers.vkey }).from(viewers).where(and(eq(viewers.code, code), gt(viewers.ts, now - 8000))),
    row.whiteId || row.blackId
      ? db.select({ id: players.id, name: players.name, elo: players.elo, guest: players.guest }).from(players)
        .where(inArray(players.id, [row.whiteId, row.blackId].filter((id): id is number => id !== null)))
      : Promise.resolve([]),
    db.select({ id: chat.id, name: chat.name, text: chat.text, createdAt: chat.createdAt })
      .from(chat).where(eq(chat.scope, `game:${code}`)).orderBy(desc(chat.id)).limit(60),
  ]);
  const profileById = new Map(profiles.map((profile) => [profile.id, profile]));
  const white = row.whiteId ? profileById.get(row.whiteId) ?? null : null;
  const black = row.blackId ? profileById.get(row.blackId) ?? null : null;
  const rem = remaining(row, now);
  const spectators = vs.filter((v) => v.vkey !== `p${row.whiteId}` && v.vkey !== `p${row.blackId}`).length;
  return {
    code: row.code,
    variant: row.variant,
    fen: row.fen,
    startFen: row.startFen,
    moves: row.moves.map(({ from, to, promo, drop }) => ({ from, to, promo, drop })),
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
    revision: row.revision,
    spectators: Math.max(0, spectators),
    watching: vs.length,
    chat: msgs.reverse().map((m) => ({ id: m.id, name: m.name, text: m.text, at: m.createdAt })),
    now,
  };
}

export async function applyServerMove(row: GameRow, color: "w" | "b", mv: { from?: string; to: string; promo?: string; drop?: string }) {
  const g = rebuild(row);
  if (g.turn() !== color) return { error: "Não é a sua vez." };
  const now = Date.now();
  const clock = advanceClock({
    timeBase: row.timeBase,
    incrementMs: row.inc,
    whiteMs: row.whiteMs,
    blackMs: row.blackMs,
    lastMoveAt: row.lastMoveAt,
  }, color, now);
  if (clock.timedOut) {
    const timeoutResult = color === "w" ? "0-1" : "1-0";
    const f = await finishGame(row, timeoutResult, "Tempo esgotado");
    return f.status === "finished" && f.result === timeoutResult && f.reason.startsWith("Tempo esgotado")
      ? { game: f, timeout: true }
      : { error: "A posição mudou; atualize antes de jogar." };
  }
  const played = g.play(mv);
  if (!played) return { error: "Lance ilegal." };
  const { whiteMs, blackMs } = clock;
  const rec: MoveRec = { san: played.san, from: played.from, to: played.to, promo: played.promo, drop: played.drop, fen: g.fen() };
  const moves = [...row.moves, rec];
  const state = g.status();
  const committed = await db.execute(sql`
    select public.commit_game_move(
      ${row.id}::integer,
      ${row.revision}::integer,
      ${row.fen}::text,
      ${JSON.stringify(moves)}::jsonb,
      ${g.fen()}::text,
      ${whiteMs}::integer,
      ${blackMs}::integer,
      ${now}::bigint,
      ${state.over ? state.result : null}::text,
      ${state.over ? state.reason : null}::text
    ) as committed
  `);
  if (committed.rows[0]?.committed !== true) return { error: "A posição mudou. Tente novamente." };
  if (state.over && row.tournamentId) {
    const finished = await db.select().from(games).where(eq(games.id, row.id)).limit(1);
    if (finished[0]) {
      const tournament = await import("./tournament");
      await tournament.onGameFinished(finished[0]);
    }
  }
  return { ok: true };
}
