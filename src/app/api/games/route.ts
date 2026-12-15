import { db } from "@/db";
import { games, players, friends } from "@/db/schema";
import { eq, and, desc, or, inArray } from "drizzle-orm";
import { currentPlayer, json } from "@/lib/server/auth";
import { expireWaitingRooms, newCode, validVariant, startFenFor } from "@/lib/server/gamesvc";
import { variantTitle } from "@/lib/variants";

export const dynamic = "force-dynamic";

type GameListRow = Pick<typeof games.$inferSelect,
  "code" | "variant" | "status" | "result" | "reason" | "moves" | "timeBase" | "inc" | "rated" |
  "createdAt" | "tournamentId" | "whiteId" | "blackId" | "creatorId" | "inviteeId"
>;

async function briefGames(rows: GameListRow[]) {
  const playerIds = [...new Set(rows.flatMap((game) => [game.whiteId, game.blackId].filter((id): id is number => id !== null)))];
  const profiles = playerIds.length
    ? await db.select({ id: players.id, name: players.name, elo: players.elo }).from(players).where(inArray(players.id, playerIds))
    : [];
  const names = new Map(profiles.map((player) => [player.id, player]));
  return rows.map((game) => ({
    code: game.code, variant: game.variant, title: variantTitle(game.variant), status: game.status,
    result: game.result, reason: game.reason, moves: game.moves.length,
    timeBase: game.timeBase, inc: game.inc, rated: game.rated, createdAt: game.createdAt,
    tournamentId: game.tournamentId,
    white: game.whiteId ? names.get(game.whiteId) ?? null : null,
    black: game.blackId ? names.get(game.blackId) ?? null : null,
    creatorId: game.creatorId, inviteeId: game.inviteeId,
  }));
}

export async function GET(req: Request) {
  const me = await currentPlayer();
  const view = new URL(req.url).searchParams.get("view") || "public";
  await expireWaitingRooms();
  const columns = {
    code: games.code, variant: games.variant, status: games.status, result: games.result, reason: games.reason,
    moves: games.moves, timeBase: games.timeBase, inc: games.inc, rated: games.rated, createdAt: games.createdAt,
    tournamentId: games.tournamentId, whiteId: games.whiteId, blackId: games.blackId,
    creatorId: games.creatorId, inviteeId: games.inviteeId,
  };
  if (view === "mine") {
    if (!me) return json({ games: [] });
    const rows = await db.select(columns).from(games)
      .where(or(eq(games.whiteId, me.id), eq(games.blackId, me.id), eq(games.creatorId, me.id), eq(games.inviteeId, me.id)))
      .orderBy(desc(games.id)).limit(40);
    return json({ games: await briefGames(rows) });
  }
  const [open, live, done] = await Promise.all([
    db.select(columns).from(games).where(and(eq(games.status, "waiting"), eq(games.isPublic, true))).orderBy(desc(games.id)).limit(20),
    db.select(columns).from(games).where(and(eq(games.status, "active"), eq(games.isPublic, true))).orderBy(desc(games.id)).limit(20),
    db.select(columns).from(games).where(and(eq(games.status, "finished"), eq(games.isPublic, true))).orderBy(desc(games.id)).limit(15),
  ]);
  const summaries = await briefGames([...open, ...live, ...done]);
  return json({
    open: summaries.slice(0, open.length),
    live: summaries.slice(open.length, open.length + live.length),
    finished: summaries.slice(open.length + live.length),
  });
}

export async function POST(req: Request) {
  const me = await currentPlayer();
  if (!me) return json({ error: "Entre com uma conta para jogar online." }, 401);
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
  let inviteeId: number | null = null;
  if (b.inviteeId !== undefined && b.inviteeId !== null) {
    const requestedInvitee = Number(b.inviteeId);
    if (!Number.isSafeInteger(requestedInvitee) || requestedInvitee < 1 || requestedInvitee === me.id) {
      return json({ error: "Convite inválido." }, 400);
    }
    const relation = await db.select({ id: friends.id }).from(friends).where(and(
      eq(friends.status, "accepted"),
      or(and(eq(friends.fromId, me.id), eq(friends.toId, requestedInvitee)), and(eq(friends.fromId, requestedInvitee), eq(friends.toId, me.id))),
    )).limit(1);
    if (!relation.length) return json({ error: "Você só pode convidar amigos." }, 403);
    inviteeId = requestedInvitee;
  }
  await db.insert(games).values({
    code, variant, whiteId: color === "w" ? me.id : null, blackId: color === "b" ? me.id : null, creatorId: me.id, inviteeId, startFen: fen, fen, moves: [],
    status: "waiting", timeBase: tb, inc: inc * 1000, whiteMs: tb, blackMs: tb, isPublic: inviteeId ? false : b.isPublic !== false, rated: !!b.rated && !me.guest, createdAt: Date.now(),
  });
  return json({ code });
}
