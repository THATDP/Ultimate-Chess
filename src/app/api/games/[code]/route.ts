import { db } from "@/db";
import { games, chat } from "@/db/schema";
import { eq } from "drizzle-orm";
import { currentPlayer, json, clean } from "@/lib/server/auth";
import { viewGame, applyServerMove, finishGame } from "@/lib/server/gamesvc";
import { canAccessGame } from "@/lib/game-access";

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
  let b: { action?: string; from?: string; to?: string; promo?: string; drop?: string; text?: string };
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
    if (row.status !== "waiting") return json({ error: "A partida já começou." }, 409);
    if (row.creatorId === me.id) return json({ error: "Você criou esta partida; aguarde um adversário." }, 400);
    if (row.inviteeId && row.inviteeId !== me.id) return json({ error: "Convite destinado a outro jogador." }, 403);
    const set = row.whiteId ? { blackId: me.id } : { whiteId: me.id };
    const now = Date.now();
    const u = await db.update(games).set({ ...set, status: "active", lastMoveAt: now, rated: row.rated && !me.guest }).where(eq(games.id, row.id)).returning();
    return json({ ok: true, joined: !!u[0] });
  }
  if (act === "cancel") {
    if (row.status === "waiting" && row.creatorId === me.id) {
      await db.delete(games).where(eq(games.id, row.id));
      return json({ ok: true });
    }
    return json({ error: "Não é possível cancelar." }, 400);
  }
  if (!color) return json({ error: "Você não é jogador desta partida." }, 403);
  if (row.status !== "active") return json({ error: "A partida não está ativa." }, 409);

  if (act === "move") {
    if (!b.to || typeof b.to !== "string" || !/^[a-p]\d{1,2}$/.test(b.to)) return json({ error: "Lance inválido." }, 400);
    const r = await applyServerMove(row, color, { from: b.from, to: b.to, promo: b.promo, drop: b.drop });
    if ("error" in r && r.error) return json({ error: r.error }, 400);
    return json({ ok: true });
  }
  if (act === "resign") {
    await finishGame(row, color === "w" ? "0-1" : "1-0", "Abandono");
    return json({ ok: true });
  }
  if (act === "abort") {
    if (row.moves.length >= 2) return json({ error: "Só é possível abortar antes do 2º lance." }, 400);
    await db.update(games).set({ status: "finished", result: "*", reason: "Partida abortada" }).where(eq(games.id, row.id));
    return json({ ok: true });
  }
  if (act === "draw") {
    if (row.drawOffer && row.drawOffer !== color) {
      await finishGame(row, "1/2-1/2", "Empate por acordo");
      return json({ ok: true });
    }
    await db.update(games).set({ drawOffer: color }).where(eq(games.id, row.id));
    return json({ ok: true });
  }
  if (act === "decline") {
    await db.update(games).set({ drawOffer: null }).where(eq(games.id, row.id));
    return json({ ok: true });
  }
  return json({ error: "Ação desconhecida" }, 400);
}
