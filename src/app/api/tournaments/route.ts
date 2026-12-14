import { db } from "@/db";
import { tournaments, tournamentPlayers, players } from "@/db/schema";
import { desc, eq } from "drizzle-orm";
import { currentPlayer, json, clean } from "@/lib/server/auth";
import { validVariant } from "@/lib/server/gamesvc";

export const dynamic = "force-dynamic";

export async function GET() {
  const ts = await db.select().from(tournaments).orderBy(desc(tournaments.id)).limit(30);
  const tp = await db.select().from(tournamentPlayers);
  const names = new Map((await db.select({ id: players.id, name: players.name }).from(players)).map((p) => [p.id, p.name]));
  return json({
    tournaments: ts.map((t) => ({ ...t, players: tp.filter((p) => p.tid === t.id).length, winner: t.winnerId ? names.get(t.winnerId) : null })),
    ranking: [...tp.reduce((m, p) => m.set(p.playerId, (m.get(p.playerId) || 0) + p.score), new Map<number, number>())]
      .map(([id, pts]) => ({ name: names.get(id) ?? "?", pts }))
      .sort((a, b) => b.pts - a.pts)
      .slice(0, 10),
  });
}

export async function POST(req: Request) {
  const me = await currentPlayer();
  if (!me) return json({ error: "Entre para criar torneios." }, 401);
  let b: { name?: string; format?: string; variant?: string; minutes?: number; inc?: number };
  try {
    b = await req.json();
  } catch {
    return json({ error: "JSON inválido" }, 400);
  }
  const name = clean(b.name, 40) || "Torneio";
  const variant = String(b.variant || "standard");
  if (!validVariant(variant)) return json({ error: "Variante inválida." }, 400);
  const format = b.format === "swiss" ? "swiss" : "elim";
  const r = await db
    .insert(tournaments)
    .values({ name, format, variant, timeBase: Math.round(Math.max(1, Math.min(60, Number(b.minutes) || 5)) * 60000), inc: Math.max(0, Math.min(30, Number(b.inc) || 0)) * 1000, creatorId: me.id, createdAt: Date.now() })
    .returning();
  await db.insert(tournamentPlayers).values({ tid: r[0].id, playerId: me.id });
  return json({ id: r[0].id });
}

export async function DELETE(req: Request) {
  const me = await currentPlayer();
  const id = Number(new URL(req.url).searchParams.get("id"));
  if (!me) return json({ error: "Não autenticado" }, 401);
  const t = (await db.select().from(tournaments).where(eq(tournaments.id, id)).limit(1))[0];
  if (!t || t.creatorId !== me.id || t.status !== "open") return json({ error: "Não é possível excluir." }, 400);
  await db.delete(tournamentPlayers).where(eq(tournamentPlayers.tid, id));
  await db.delete(tournaments).where(eq(tournaments.id, id));
  return json({ ok: true });
}
