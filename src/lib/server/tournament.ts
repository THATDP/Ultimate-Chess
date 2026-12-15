import { db } from "@/db";
import { games, players, tournaments, tournamentMatches, tournamentPlayers } from "@/db/schema";
import { and, eq, sql } from "drizzle-orm";
import { newCode, startFenFor } from "./gamesvc";
import { planTournamentRound } from "@/lib/tournament-pairings";

type T = typeof tournaments.$inferSelect;
type G = typeof games.$inferSelect;

function maxRoundsFor(tournament: T, count: number) {
  return tournament.format === "swiss" ? Math.max(2, Math.ceil(Math.log2(count))) : Math.ceil(Math.log2(count));
}

async function finishIfReady(tid: number) {
  const response = await db.execute(sql`select public.finalize_tournament(${tid}::integer) as result`);
  return (response.rows[0]?.result as { finished?: boolean } | undefined)?.finished === true;
}

export async function startRound(tid: number, requestedMaxRounds?: number) {
  const tournament = (await db.select().from(tournaments).where(eq(tournaments.id, tid)).limit(1))[0];
  if (!tournament || (tournament.status !== "open" && tournament.status !== "running")) return false;

  const participants = await db.select().from(tournamentPlayers).where(eq(tournamentPlayers.tid, tid));
  const elos = new Map((await db.select({ id: players.id, elo: players.elo }).from(players)).map((player) => [player.id, player.elo]));
  const previous = tournament.format === "swiss"
    ? await db.select({ whiteId: tournamentMatches.whiteId, blackId: tournamentMatches.blackId })
      .from(tournamentMatches).where(eq(tournamentMatches.tid, tid))
    : [];
  const pairs = planTournamentRound(
    tournament.format === "swiss" ? "swiss" : "elim",
    participants,
    previous,
    elos,
  );
  if (!pairs.length) return false;

  const roundPairs = pairs.map(([first, second]) => {
    if (second === null) return { whiteId: first, blackId: null };
    const [whiteId, blackId] = Math.random() < 0.5 ? [first, second] : [second, first];
    return { whiteId, blackId, code: newCode(), fen: startFenFor(tournament.variant) };
  });
  const maxRounds = tournament.status === "open"
    ? requestedMaxRounds ?? maxRoundsFor(tournament, participants.length)
    : null;
  const result = await db.execute(sql`
    select public.commit_tournament_round(
      ${tid}::integer,
      ${tournament.round}::integer,
      ${maxRounds}::integer,
      ${JSON.stringify(roundPairs)}::jsonb
    ) as committed
  `);
  const committed = result.rows[0]?.committed === true;
  if (committed) await checkRound(tid);
  return committed;
}

async function checkRound(tid: number) {
  if (await finishIfReady(tid)) return;
  const tournament = (await db.select().from(tournaments).where(eq(tournaments.id, tid)).limit(1))[0];
  if (!tournament || tournament.status !== "running" || tournament.round < 1) return;
  const matches = await db.select({ result: tournamentMatches.result })
    .from(tournamentMatches)
    .where(and(eq(tournamentMatches.tid, tid), eq(tournamentMatches.round, tournament.round)));
  if (!matches.length || matches.some((match) => match.result === "*")) return;
  await startRound(tid);
}

export async function onGameFinished(game: G) {
  if (!game.tournamentId || !game.code) return;
  // The finish_game RPC has already committed this result and tournament score
  // atomically; this step only creates the next round or finalizes the field.
  await checkRound(game.tournamentId);
}
