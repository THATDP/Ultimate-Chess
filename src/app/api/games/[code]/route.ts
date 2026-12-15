import { db } from "@/db";
import { games, chat } from "@/db/schema";
import { and, eq, gt, isNull, or, sql } from "drizzle-orm";
import { currentPlayer, json, clean } from "@/lib/server/auth";
import { viewGame, applyServerMove, finishGame, expireWaitingRooms, remaining } from "@/lib/server/gamesvc";
import { canAccessGame } from "@/lib/game-access";
import { isUnjoinedRoomExpired, WAITING_ROOM_TTL_MS } from "@/lib/game-lifecycle";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ code: string }> };

export async function GET(req: Request, { params }: Ctx) {
  const { code } = await params;
  const me = await currentPlayer();
  const v = new URL(req.url).searchParams.get("v") || "";
  const vkey = me ? `p${me.id}` : `a${v.slice(0, 16).replace(/[^\w]/g, "")}`;
  const view = await viewGame(code.toUpperCase(), me?.id ?? null, vkey);
  if (!view) return json({ error: "Partida não encontrada." }, 404);
  return json(view);
}

export async function POST(req: Request, { params }: Ctx) {
  const { code: raw } = await params;
  const code = raw.toUpperCase();
  const me = await currentPlayer();
  if (!me) return json({ error: "Entre com uma conta para jogar online." }, 401);
  let b: { action?: string; from?: string; to?: string; promo?: string; drop?: string; text?: string; expected_revision?: number };
  try {
    b = await req.json();
  } catch {
    return json({ error: "JSON inválido" }, 400);
  }
  const rows = await db.select().from(games).where(eq(games.code, code)).limit(1);
  const row = rows[0];
  if (!row) return json({ error: "Partida não encontrada." }, 404);
  if (!canAccessGame({
    isPublic: row.isPublic,
    creatorId: row.creatorId,
    whiteId: row.whiteId,
    blackId: row.blackId,
    inviteeId: row.inviteeId,
  }, me.id)) return json({ error: "Partida não encontrada." }, 404);
  const color = row.whiteId === me.id ? "w" : row.blackId === me.id ? "b" : null;
  const act = b.action;

  if (act === "chat") {
    const text = clean(b.text, 200);
    if (!text) return json({ error: "Mensagem vazia" }, 400);
    await db.insert(chat).values({ scope: `game:${code}`, playerId: me.id, name: me.name, text, createdAt: Date.now() });
    return json({ ok: true });
  }
  if (act === "join") {
    if (row.status !== "waiting") return json({ error: "A partida já começou ou expirou." }, 409);
    if (isUnjoinedRoomExpired(row, Date.now())) {
      await expireWaitingRooms();
      return json({ error: "A sala expirou após 10 minutos sem adversário." }, 409);
    }
    if (row.creatorId === me.id) return json({ error: "Você criou esta partida; aguarde um adversário." }, 400);
    if (row.inviteeId && row.inviteeId !== me.id) return json({ error: "Convite destinado a outro jogador." }, 403);
    const whiteSlot = !row.whiteId;
    const now = Date.now();
    const joinCutoff = now - WAITING_ROOM_TTL_MS;
    const joined = await db.update(games).set({
      ...(whiteSlot ? { whiteId: me.id } : { blackId: me.id }),
      status: "active", lastMoveAt: now, rated: row.rated && !me.guest,
      revision: sql`${games.revision} + 1`,
    }).where(and(
      eq(games.id, row.id), eq(games.status, "waiting"), eq(games.revision, row.revision), gt(games.createdAt, joinCutoff),
      whiteSlot ? isNull(games.whiteId) : isNull(games.blackId),
    )).returning({ id: games.id });
    if (!joined[0]) return json({ error: "Outro jogador entrou antes de você." }, 409);
    return json({ ok: true, joined: true });
  }
  if (act === "cancel") {
    if (row.status !== "waiting" || row.creatorId !== me.id || (row.whiteId !== null && row.blackId !== null)) {
      return json({ error: "Só o criador pode cancelar uma sala ainda sem adversário." }, 403);
    }
    const cancelled = await db.update(games).set({
      status: "cancelled", result: "*", reason: "Sala cancelada pelo criador", drawOffer: null,
      revision: sql`${games.revision} + 1`,
    }).where(and(eq(games.id, row.id), eq(games.status, "waiting"), eq(games.creatorId, me.id), eq(games.revision, row.revision))).returning({ id: games.id });
    return cancelled[0] ? json({ ok: true }) : json({ error: "A sala mudou; atualize antes de cancelar." }, 409);
  }
  if (!color) return json({ error: "Você não é jogador desta partida." }, 403);
  if (row.status !== "active") return json({ error: "A partida não está ativa." }, 409);
  if (act !== "move" && row.timeBase > 0) {
    const clocks = remaining(row);
    const timeoutResult = clocks.w <= 0 ? "0-1" : clocks.b <= 0 ? "1-0" : null;
    if (timeoutResult) {
      const finished = await finishGame(row, timeoutResult, clocks.w <= 0 ? "Tempo esgotado (Brancas)" : "Tempo esgotado (Pretas)");
      if (finished.status !== "finished" || finished.result !== timeoutResult || !finished.reason.startsWith("Tempo esgotado")) {
        return json({ error: "A posição mudou; atualize o estado." }, 409);
      }
      return json({ error: "A partida terminou por tempo; atualize o estado." }, 409);
    }
  }

  if (act === "move") {
    if (b.expected_revision !== undefined && !Number.isSafeInteger(b.expected_revision)) {
      return json({ error: "Revisão inválida." }, 400);
    }
    if (b.expected_revision !== undefined && b.expected_revision !== row.revision) {
      return json({ error: "A posição mudou; atualize antes de jogar." }, 409);
    }
    if (!b.to || typeof b.to !== "string" || !/^[a-p]\d{1,2}$/.test(b.to)) return json({ error: "Lance inválido." }, 400);
    const r = await applyServerMove(row, color, { from: b.from, to: b.to, promo: b.promo, drop: b.drop });
    if ("error" in r && r.error) return json({ error: r.error }, 400);
    return json({ ok: true });
  }
  if (act === "resign") {
    const result = color === "w" ? "0-1" : "1-0";
    const finished = await finishGame(row, result, "Abandono");
    return finished.status === "finished" && finished.result === result
      ? json({ ok: true })
      : json({ error: "A partida mudou; atualize o estado." }, 409);
  }
  if (act === "abort") {
    if (row.tournamentId) return json({ error: "Partidas de torneio não podem ser abortadas; abandone a partida para registrar o resultado." }, 409);
    if (row.moves.length >= 2) return json({ error: "Só é possível abortar antes do 2º lance." }, 400);
    const aborted = await db.update(games).set({
      status: "finished", result: "*", reason: "Partida abortada", drawOffer: null,
      revision: sql`${games.revision} + 1`,
    }).where(and(eq(games.id, row.id), eq(games.status, "active"), eq(games.revision, row.revision))).returning({ id: games.id });
    return aborted[0] ? json({ ok: true }) : json({ error: "A posição mudou; atualize antes de abortar." }, 409);
  }
  if (act === "draw") {
    if (row.drawOffer && row.drawOffer !== color) {
      const finished = await finishGame(row, "1/2-1/2", "Empate por acordo");
      return finished.status === "finished" && finished.result === "1/2-1/2"
        ? json({ ok: true })
        : json({ error: "A partida mudou; atualize o estado." }, 409);
    }
    const offered = await db.update(games).set({ drawOffer: color, revision: sql`${games.revision} + 1` })
      .where(and(eq(games.id, row.id), eq(games.status, "active"), eq(games.revision, row.revision))).returning({ id: games.id });
    return offered[0] ? json({ ok: true }) : json({ error: "A partida mudou; tente novamente." }, 409);
  }
  if (act === "decline") {
    const opponentColor = color === "w" ? "b" : "w";
    if (row.drawOffer !== opponentColor) return json({ error: "Não há oferta de empate do adversário." }, 400);
    const declined = await db.update(games).set({ drawOffer: null, revision: sql`${games.revision} + 1` })
      .where(and(eq(games.id, row.id), eq(games.status, "active"), eq(games.revision, row.revision))).returning({ id: games.id });
    return declined[0] ? json({ ok: true }) : json({ error: "A partida mudou; tente novamente." }, 409);
  }
  return json({ error: "Ação desconhecida" }, 400);
}
