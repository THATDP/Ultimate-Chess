import { db } from "@/db";
import { tournaments, tournamentPlayers, players } from "@/db/schema";
import { desc, eq, sql } from "drizzle-orm";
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
  let body: { name?: string; format?: string; variant?: string; minutes?: number; inc?: number };
  try {
    body = await req.json();
  } catch {
    return json({ error: "JSON inválido" }, 400);
  }
  const name = clean(body.name, 40) || "Torneio";
  const variant = String(body.variant || "standard");
  if (!validVariant(variant)) return json({ error: "Variante inválida." }, 400);
  const format = body.format === "swiss" ? "swiss" : "elim";
  const minutes = Math.max(1, Math.min(60, Number(body.minutes) || 5));
  const inc = Math.max(0, Math.min(30, Number(body.inc) || 0));
  const result = await db.execute(sql`
    select public.create_tournament(
      ${name}::text, ${format}::text, ${variant}::text,
      ${Math.round(minutes * 60000)}::integer, ${inc * 1000}::integer,
      ${me.id}::integer, ${Date.now()}::bigint
    ) as id
  `);
  const id = Number(result.rows[0]?.id);
  if (!Number.isSafeInteger(id) || id < 1) return json({ error: "Não foi possível criar o torneio." }, 500);
  return json({ id });
}

export async function DELETE(req: Request) {
  const me = await currentPlayer();
  if (!me) return json({ error: "Entre para excluir torneios." }, 401);
  const id = Number(new URL(req.url).searchParams.get("id"));
  if (!Number.isSafeInteger(id) || id < 1) return json({ error: "Torneio inválido." }, 400);
  const result = await db.execute(sql`select public.delete_tournament(${id}::integer, ${me.id}::integer) as deleted`);
  return result.rows[0]?.deleted === true
    ? json({ ok: true })
    : json({ error: "Só o criador pode excluir um torneio aberto sem partidas ativas." }, 409);
}
