import { db } from "@/db";
import { tournaments, tournamentPlayers, tournamentMatches, players } from "@/db/schema";
import { eq, and } from "drizzle-orm";
import { currentPlayer, json } from "@/lib/server/auth";
import { startRound } from "@/lib/server/tournament";
import { variantTitle } from "@/lib/variants";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

export async function GET(_: Request, { params }: Ctx) {
  const id = Number((await params).id);
  const t = (await db.select().from(tournaments).where(eq(tournaments.id, id)).limit(1))[0];
  if (!t) return json({ error: "Torneio não encontrado." }, 404);
  const me = await currentPlayer();
  const tp = await db.select().from(tournamentPlayers).where(eq(tournamentPlayers.tid, id));
  const ms = await db.select().from(tournamentMatches).where(eq(tournamentMatches.tid, id));
  const ps = await db.select({ id: players.id, name: players.name, elo: players.elo }).from(players);
  const nm = new Map(ps.map((p) => [p.id, p]));
  return json({
    tournament: { ...t, title: variantTitle(t.variant), winner: t.winnerId ? nm.get(t.winnerId)?.name : null },
    players: tp.map((p) => ({ id: p.playerId, name: nm.get(p.playerId)?.name, elo: nm.get(p.playerId)?.elo, score: p.score, eliminated: p.eliminated })).sort((a, b) => b.score - a.score),
    matches: ms.map((m) => ({ ...m, white: nm.get(m.whiteId)?.name, black: m.blackId ? nm.get(m.blackId)?.name : null })).sort((a, b) => a.round - b.round || a.id - b.id),
    meId: me?.id ?? null,
  });
}

export async function POST(req: Request, { params }: Ctx) {
  const id = Number((await params).id);
  const me = await currentPlayer();
  if (!me) return json({ error: "Entre para participar." }, 401);
  const { action } = (await req.json().catch(() => ({}))) as { action?: string };
  const t = (await db.select().from(tournaments).where(eq(tournaments.id, id)).limit(1))[0];
  if (!t) return json({ error: "Torneio não encontrado." }, 404);
  if (action === "join") {
    if (t.status !== "open") return json({ error: "Inscrições encerradas." }, 400);
    await db.insert(tournamentPlayers).values({ tid: id, playerId: me.id }).onConflictDoNothing();
    return json({ ok: true });
  }
  if (action === "leave") {
    if (t.status !== "open") return json({ error: "Inscrições encerradas." }, 400);
    await db.delete(tournamentPlayers).where(and(eq(tournamentPlayers.tid, id), eq(tournamentPlayers.playerId, me.id)));
    return json({ ok: true });
  }
  if (action === "start") {
    if (t.creatorId !== me.id) return json({ error: "Somente o criador inicia o torneio." }, 403);
    if (t.status !== "open") return json({ error: "Torneio já iniciado." }, 400);
    const n = (await db.select().from(tournamentPlayers).where(eq(tournamentPlayers.tid, id))).length;
    if (n < 2) return json({ error: "São necessários ao menos 2 jogadores." }, 400);
    const maxRounds = t.format === "swiss" ? Math.max(2, Math.ceil(Math.log2(n))) : Math.ceil(Math.log2(n));
    await db.update(tournaments).set({ maxRounds }).where(eq(tournaments.id, id));
    await startRound(id);
    return json({ ok: true });
  }
  return json({ error: "Ação desconhecida" }, 400);
}
