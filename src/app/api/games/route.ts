import { db } from "@/db";
import { games, players } from "@/db/schema";
import { eq, and, desc, or } from "drizzle-orm";
import { currentPlayer, json } from "@/lib/server/auth";
import { newCode, validVariant, startFenFor } from "@/lib/server/gamesvc";
import { variantTitle } from "@/lib/variants";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const me = await currentPlayer();
  const view = new URL(req.url).searchParams.get("view") || "public";
  const names = new Map((await db.select({ id: players.id, name: players.name, elo: players.elo }).from(players)).map((p) => [p.id, p]));
  const brief = (g: typeof games.$inferSelect) => ({
    code: g.code, variant: g.variant, title: variantTitle(g.variant), status: g.status, result: g.result, reason: g.reason, moves: g.moves.length,
    timeBase: g.timeBase, inc: g.inc, rated: g.rated, createdAt: g.createdAt, tournamentId: g.tournamentId,
    white: g.whiteId ? names.get(g.whiteId) ?? null : null, black: g.blackId ? names.get(g.blackId) ?? null : null, creatorId: g.creatorId, inviteeId: g.inviteeId,
  });
  if (view === "mine") {
    if (!me) return json({ games: [] });
    const rows = await db.select().from(games).where(or(eq(games.whiteId, me.id), eq(games.blackId, me.id), eq(games.creatorId, me.id))).orderBy(desc(games.id)).limit(40);
    return json({ games: rows.map(brief) });
  }
  const open = await db.select().from(games).where(and(eq(games.status, "waiting"), eq(games.isPublic, true))).orderBy(desc(games.id)).limit(20);
  const live = await db.select().from(games).where(and(eq(games.status, "active"), eq(games.isPublic, true))).orderBy(desc(games.id)).limit(20);
  const done = await db.select().from(games).where(and(eq(games.status, "finished"), eq(games.isPublic, true))).orderBy(desc(games.id)).limit(15);
  return json({ open: open.map(brief), live: live.map(brief), finished: done.map(brief) });
}

export async function POST(req: Request) {
  const me = await currentPlayer();
  if (!me) return json({ error: "Entre ou jogue como convidado primeiro." }, 401);
  let b: { variant?: string; minutes?: number; inc?: number; color?: string; isPublic?: boolean; rated?: boolean; inviteeId?: number };
  try {
    b = await req.json();
  } catch {
    return json({ error: "JSON inválido" }, 400);
  }
  const variant = String(b.variant || "standard");
  if (!validVariant(variant)) return json({ error: "Variante inválida." }, 400);
  const minutes = Math.max(0, Math.min(180, Number(b.minutes) || 0));
  const inc = Math.max(0, Math.min(60, Number(b.inc) || 0));
  const tb = Math.round(minutes * 60000);
  const color = b.color === "w" || b.color === "b" ? b.color : Math.random() < 0.5 ? "w" : "b";
  const fen = startFenFor(variant);
  const code = newCode();
  const inviteeId = b.inviteeId && Number.isInteger(b.inviteeId) ? b.inviteeId : null;
  await db.insert(games).values({
    code, variant, whiteId: color === "w" ? me.id : null, blackId: color === "b" ? me.id : null, creatorId: me.id, inviteeId, startFen: fen, fen, moves: [],
    status: "waiting", timeBase: tb, inc: inc * 1000, whiteMs: tb, blackMs: tb, isPublic: inviteeId ? false : b.isPublic !== false, rated: !!b.rated && !me.guest, createdAt: Date.now(),
  });
  return json({ code });
}
