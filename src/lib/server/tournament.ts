import { db } from "@/db";
import { games, players, tournaments, tournamentMatches, tournamentPlayers } from "@/db/schema";
import { eq, and } from "drizzle-orm";
import { newCode, startFenFor } from "./gamesvc";

type T = typeof tournaments.$inferSelect;
type G = typeof games.$inferSelect;

async function createMatchGame(t: T, whiteId: number, blackId: number): Promise<string> {
  const code = newCode();
  const fen = startFenFor(t.variant);
  const now = Date.now();
  await db.insert(games).values({
    code, variant: t.variant, whiteId, blackId, creatorId: whiteId, startFen: fen, fen, moves: [], status: "active", timeBase: t.timeBase, inc: t.inc,
    whiteMs: t.timeBase, blackMs: t.timeBase, lastMoveAt: now, isPublic: true, rated: true, tournamentId: t.id, createdAt: now,
  });
  return code;
}

const shuffle = <A,>(a: A[]) => a.map((x) => [Math.random(), x] as const).sort((p, q) => p[0] - q[0]).map((x) => x[1]);

export async function startRound(tid: number) {
  const tr = await db.select().from(tournaments).where(eq(tournaments.id, tid)).limit(1);
  const t = tr[0];
  if (!t) return;
  const round = t.round + 1;
  const ps = await db.select().from(tournamentPlayers).where(eq(tournamentPlayers.tid, tid));
  const elos = new Map((await db.select({ id: players.id, elo: players.elo }).from(players)).map((p) => [p.id, p.elo]));
  let pool = ps.filter((p) => !p.eliminated);
  const pairs: [number, number | null][] = [];
  if (t.format === "elim") {
    pool = shuffle(pool);
    for (let i = 0; i < pool.length; i += 2) pairs.push([pool[i].playerId, pool[i + 1]?.playerId ?? null]);
  } else {
    const prev = await db.select().from(tournamentMatches).where(eq(tournamentMatches.tid, tid));
    const met = new Set(prev.map((m) => [m.whiteId, m.blackId].sort().join("-")));
    pool.sort((a, b) => b.score - a.score || (elos.get(b.playerId) ?? 0) - (elos.get(a.playerId) ?? 0));
    let rest = pool.slice();
    if (rest.length % 2) {
      const cand = [...rest].reverse().find((p) => !p.hadBye) ?? rest[rest.length - 1];
      rest = rest.filter((p) => p !== cand);
      pairs.push([cand.playerId, null]);
      await db.update(tournamentPlayers).set({ hadBye: true }).where(eq(tournamentPlayers.id, cand.id));
    }
    while (rest.length) {
      const a = rest.shift()!;
      let idx = rest.findIndex((b) => !met.has([a.playerId, b.playerId].sort().join("-")));
      if (idx < 0) idx = 0;
      const [b] = rest.splice(idx, 1);
      pairs.push([a.playerId, b.playerId]);
    }
  }
  await db.update(tournaments).set({ round, status: "running" }).where(eq(tournaments.id, tid));
  for (const [a, b] of pairs) {
    if (b === null) {
      await db.insert(tournamentMatches).values({ tid, round, whiteId: a, blackId: null, result: "1-0" });
      await db.update(tournamentPlayers).set({ score: (ps.find((p) => p.playerId === a)?.score ?? 0) + 1 }).where(and(eq(tournamentPlayers.tid, tid), eq(tournamentPlayers.playerId, a)));
      continue;
    }
    const [w, bl] = Math.random() < 0.5 ? [a, b] : [b, a];
    const code = await createMatchGame(t, w, bl);
    await db.insert(tournamentMatches).values({ tid, round, whiteId: w, blackId: bl, gameCode: code });
  }
  await checkRound(tid);
}

async function checkRound(tid: number) {
  const tr = await db.select().from(tournaments).where(eq(tournaments.id, tid)).limit(1);
  const t = tr[0];
  if (!t || t.status === "finished") return;
  const ms = await db.select().from(tournamentMatches).where(and(eq(tournamentMatches.tid, tid), eq(tournamentMatches.round, t.round)));
  if (ms.some((m) => m.result === "*")) return;
  const ps = await db.select().from(tournamentPlayers).where(eq(tournamentPlayers.tid, tid));
  const alive = ps.filter((p) => !p.eliminated);
  const finish = async (winnerId: number | null) => {
    await db.update(tournaments).set({ status: "finished", winnerId }).where(eq(tournaments.id, tid));
    if (winnerId) {
      const w = await db.select().from(players).where(eq(players.id, winnerId)).limit(1);
      if (w[0]) await db.update(players).set({ xp: w[0].xp + 150 }).where(eq(players.id, winnerId));
    }
  };
  if (t.format === "elim") {
    if (alive.length <= 1) return finish(alive[0]?.playerId ?? null);
    return startRound(tid);
  }
  if (t.round >= t.maxRounds) {
    const elos = new Map((await db.select({ id: players.id, elo: players.elo }).from(players)).map((p) => [p.id, p.elo]));
    const top = [...ps].sort((a, b) => b.score - a.score || (elos.get(b.playerId) ?? 0) - (elos.get(a.playerId) ?? 0))[0];
    return finish(top?.playerId ?? null);
  }
  return startRound(tid);
}

export async function onGameFinished(g: G) {
  if (!g.tournamentId || !g.code) return;
  const tid = g.tournamentId;
  const mr = await db.select().from(tournamentMatches).where(and(eq(tournamentMatches.tid, tid), eq(tournamentMatches.gameCode, g.code))).limit(1);
  const m = mr[0];
  if (!m || m.result !== "*") return;
  let result = g.result;
  if (result === "*") result = "1/2-1/2";
  await db.update(tournamentMatches).set({ result }).where(eq(tournamentMatches.id, m.id));
  const t = (await db.select().from(tournaments).where(eq(tournaments.id, tid)).limit(1))[0];
  const addScore = async (pid: number | null, v: number) => {
    if (!pid) return;
    const r = (await db.select().from(tournamentPlayers).where(and(eq(tournamentPlayers.tid, tid), eq(tournamentPlayers.playerId, pid))).limit(1))[0];
    if (r) await db.update(tournamentPlayers).set({ score: r.score + v }).where(eq(tournamentPlayers.id, r.id));
  };
  if (t?.format === "elim") {
    // Empate: critério Armageddon — as Pretas avançam.
    const winner = result === "1-0" ? m.whiteId : m.blackId;
    const loser = winner === m.whiteId ? m.blackId : m.whiteId;
    await addScore(winner, 1);
    if (loser) await db.update(tournamentPlayers).set({ eliminated: true }).where(and(eq(tournamentPlayers.tid, tid), eq(tournamentPlayers.playerId, loser)));
  } else {
    await addScore(m.whiteId, result === "1-0" ? 1 : result === "0-1" ? 0 : 0.5);
    await addScore(m.blackId, result === "0-1" ? 1 : result === "1-0" ? 0 : 0.5);
  }
  await checkRound(tid);
}
