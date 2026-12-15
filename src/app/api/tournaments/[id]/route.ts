import { db } from "@/db";
import { tournaments, tournamentPlayers, tournamentMatches, players } from "@/db/schema";
import { eq, inArray, sql } from "drizzle-orm";
import { currentPlayer, json } from "@/lib/server/auth";
import { startRound } from "@/lib/server/tournament";
import { variantTitle } from "@/lib/variants";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

function parseId(raw: string) {
  const id = Number(raw);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

export async function GET(_: Request, { params }: Ctx) {
  const id = parseId((await params).id);
  if (id === null) return json({ error: "Torneio inválido." }, 400);
  const t = (await db.select().from(tournaments).where(eq(tournaments.id, id)).limit(1))[0];
  if (!t) return json({ error: "Torneio não encontrado." }, 404);
  const [me, tp, ms] = await Promise.all([
    currentPlayer(),
    db.select().from(tournamentPlayers).where(eq(tournamentPlayers.tid, id)),
    db.select().from(tournamentMatches).where(eq(tournamentMatches.tid, id)),
  ]);
  const playerIds = [...new Set([
    ...tp.map((player) => player.playerId),
    ...ms.flatMap((match) => [match.whiteId, match.blackId]),
    ...(t.winnerId ? [t.winnerId] : []),
  ].filter((playerId): playerId is number => playerId !== null))];
  const ps = playerIds.length
    ? await db.select({ id: players.id, name: players.name, elo: players.elo }).from(players).where(inArray(players.id, playerIds))
    : [];
  const nm = new Map(ps.map((p) => [p.id, p]));
  return json({
    tournament: { ...t, title: variantTitle(t.variant), winner: t.winnerId ? nm.get(t.winnerId)?.name : null },
    players: tp.map((p) => ({ id: p.playerId, name: nm.get(p.playerId)?.name, elo: nm.get(p.playerId)?.elo, score: p.score, eliminated: p.eliminated })).sort((a, b) => b.score - a.score),
    matches: ms.map((m) => ({ ...m, white: nm.get(m.whiteId)?.name, black: m.blackId ? nm.get(m.blackId)?.name : null })).sort((a, b) => a.round - b.round || a.id - b.id),
    meId: me?.id ?? null,
  });
}

export async function POST(req: Request, { params }: Ctx) {
  const id = parseId((await params).id);
  if (id === null) return json({ error: "Torneio inválido." }, 400);
  const me = await currentPlayer();
  if (!me) return json({ error: "Entre para participar." }, 401);
  const body = (await req.json().catch(() => ({}))) as { action?: string };
  const tournament = (await db.select().from(tournaments).where(eq(tournaments.id, id)).limit(1))[0];
  if (!tournament) return json({ error: "Torneio não encontrado." }, 404);

  if (body.action === "join") {
    const result = await db.execute(sql`select public.join_tournament(${id}::integer, ${me.id}::integer) as ok`);
    return result.rows[0]?.ok === true ? json({ ok: true }) : json({ error: "Inscrições encerradas." }, 409);
  }
  if (body.action === "leave") {
    const result = await db.execute(sql`select public.leave_tournament(${id}::integer, ${me.id}::integer) as ok`);
    return result.rows[0]?.ok === true ? json({ ok: true }) : json({ error: "Inscrições encerradas." }, 409);
  }
  if (body.action === "start") {
    if (tournament.creatorId !== me.id) return json({ error: "Somente o criador inicia o torneio." }, 403);
    if (tournament.status !== "open") return json({ error: "Torneio já iniciado." }, 409);
    const count = (await db.select({ id: tournamentPlayers.id }).from(tournamentPlayers).where(eq(tournamentPlayers.tid, id))).length;
    if (count < 2) return json({ error: "São necessários ao menos 2 jogadores." }, 400);
    const maxRounds = tournament.format === "swiss" ? Math.max(2, Math.ceil(Math.log2(count))) : Math.ceil(Math.log2(count));
    const started = await startRound(id, maxRounds);
    return started ? json({ ok: true }) : json({ error: "O torneio mudou durante a inicialização. Atualize e tente novamente." }, 409);
  }
  return json({ error: "Ação desconhecida." }, 400);
}
