import { db } from "@/db";
import { players, friends, chat, games } from "@/db/schema";
import { eq, or, and, desc, gt } from "drizzle-orm";
import { currentPlayer, json, clean, pub } from "@/lib/server/auth";
import { newCode, startFenFor, validVariant } from "@/lib/server/gamesvc";
import { variantTitle } from "@/lib/variants";

export const dynamic = "force-dynamic";

export async function GET() {
  const me = await currentPlayer();
  const now = Date.now();
  const board = await db.select().from(players).orderBy(desc(players.elo)).limit(25);
  const msgs = await db.select().from(chat).where(eq(chat.scope, "global")).orderBy(desc(chat.id)).limit(60);
  const base = {
    leaderboard: board.filter((p) => !p.guest || p.wins + p.losses + p.draws > 0).map((p) => ({ ...pub(p), online: now - p.lastSeen < 60000 })),
    chat: msgs.reverse().map((m) => ({ id: m.id, name: m.name, text: m.text, at: m.createdAt })),
    online: (await db.select({ id: players.id }).from(players).where(gt(players.lastSeen, now - 60000))).length,
  };
  if (!me) return json({ ...base, friends: [], incoming: [], invites: [] });
  const rel = await db.select().from(friends).where(or(eq(friends.fromId, me.id), eq(friends.toId, me.id)));
  const ids = rel.map((r) => (r.fromId === me.id ? r.toId : r.fromId));
  const ps = ids.length ? (await db.select().from(players)).filter((p) => ids.includes(p.id)) : [];
  const list = rel.map((r) => {
    const other = ps.find((p) => p.id === (r.fromId === me.id ? r.toId : r.fromId));
    return { relId: r.id, status: r.status === "accepted" ? "friend" : r.fromId === me.id ? "outgoing" : "incoming", player: other ? { ...pub(other), online: now - other.lastSeen < 60000 } : null };
  });
  const inv = await db.select().from(games).where(and(eq(games.inviteeId, me.id), eq(games.status, "waiting"))).orderBy(desc(games.id)).limit(10);
  const invites = await Promise.all(
    inv.map(async (g) => {
      const c = (await db.select({ name: players.name }).from(players).where(eq(players.id, g.creatorId)).limit(1))[0];
      return { code: g.code, from: c?.name ?? "?", title: variantTitle(g.variant), minutes: g.timeBase / 60000, inc: g.inc / 1000 };
    }),
  );
  return json({ ...base, friends: list.filter((l) => l.status === "friend" || l.status === "outgoing"), incoming: list.filter((l) => l.status === "incoming"), invites });
}

export async function POST(req: Request) {
  const me = await currentPlayer();
  if (!me) return json({ error: "Entre para usar a comunidade." }, 401);
  let b: { action?: string; name?: string; relId?: number; text?: string; friendId?: number; variant?: string; minutes?: number; inc?: number };
  try {
    b = await req.json();
  } catch {
    return json({ error: "JSON inválido" }, 400);
  }
  if (b.action === "chat") {
    const text = clean(b.text, 240);
    if (!text) return json({ error: "Mensagem vazia" }, 400);
    await db.insert(chat).values({ scope: "global", playerId: me.id, name: me.name, text, createdAt: Date.now() });
    return json({ ok: true });
  }
  if (b.action === "add") {
    const name = clean(b.name, 20);
    const t = (await db.select().from(players).where(eq(players.name, name)).limit(1))[0];
    if (!t) return json({ error: "Jogador não encontrado." }, 404);
    if (t.id === me.id) return json({ error: "Você não pode adicionar a si mesmo." }, 400);
    const ex = await db.select().from(friends).where(or(and(eq(friends.fromId, me.id), eq(friends.toId, t.id)), and(eq(friends.fromId, t.id), eq(friends.toId, me.id)))).limit(1);
    if (ex[0]) {
      if (ex[0].status === "pending" && ex[0].toId === me.id) {
        await db.update(friends).set({ status: "accepted" }).where(eq(friends.id, ex[0].id));
      }
      return json({ ok: true });
    }
    await db.insert(friends).values({ fromId: me.id, toId: t.id });
    return json({ ok: true });
  }
  if (b.action === "accept" || b.action === "remove") {
    const r = (await db.select().from(friends).where(eq(friends.id, Number(b.relId))).limit(1))[0];
    if (!r || (r.fromId !== me.id && r.toId !== me.id)) return json({ error: "Relação não encontrada." }, 404);
    if (b.action === "accept") {
      if (r.toId !== me.id) return json({ error: "Somente o destinatário aceita." }, 403);
      await db.update(friends).set({ status: "accepted" }).where(eq(friends.id, r.id));
    } else await db.delete(friends).where(eq(friends.id, r.id));
    return json({ ok: true });
  }
  if (b.action === "challenge") {
    const fid = Number(b.friendId);
    const rel = await db.select().from(friends).where(and(eq(friends.status, "accepted"), or(and(eq(friends.fromId, me.id), eq(friends.toId, fid)), and(eq(friends.fromId, fid), eq(friends.toId, me.id))))).limit(1);
    if (!rel[0]) return json({ error: "Você só pode desafiar amigos." }, 403);
    const variant = String(b.variant || "standard");
    if (!validVariant(variant)) return json({ error: "Variante inválida." }, 400);
    const tb = Math.round(Math.max(0, Math.min(180, Number(b.minutes) || 0)) * 60000);
    const fen = startFenFor(variant);
    const code = newCode();
    const white = Math.random() < 0.5;
    await db.insert(games).values({
      code, variant, whiteId: white ? me.id : null, blackId: white ? null : me.id, creatorId: me.id, inviteeId: fid, startFen: fen, fen, moves: [], status: "waiting",
      timeBase: tb, inc: Math.max(0, Math.min(60, Number(b.inc) || 0)) * 1000, whiteMs: tb, blackMs: tb, isPublic: false, rated: false, createdAt: Date.now(),
    });
    return json({ code });
  }
  return json({ error: "Ação desconhecida" }, 400);
}
