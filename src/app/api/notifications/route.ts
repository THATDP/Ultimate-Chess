import { db } from "@/db";
import { notifications } from "@/db/schema";
import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { currentPlayer, json } from "@/lib/server/auth";

export const dynamic = "force-dynamic";

export async function GET() {
  const me = await currentPlayer();
  if (!me) return json({ error: "Entre para consultar notificações." }, 401);

  const [items, unreadRows] = await Promise.all([
    db.select({
      id: notifications.id,
      kind: notifications.kind,
      title: notifications.title,
      body: notifications.body,
      href: notifications.href,
      createdAt: notifications.createdAt,
      readAt: notifications.readAt,
    }).from(notifications)
      .where(eq(notifications.recipientId, me.id))
      .orderBy(desc(notifications.createdAt), desc(notifications.id))
      .limit(40),
    db.select({ count: sql<number>`count(*)::int` }).from(notifications)
      .where(and(eq(notifications.recipientId, me.id), isNull(notifications.readAt))),
  ]);

  return json({ notifications: items, unread: Number(unreadRows[0]?.count ?? 0) });
}

export async function POST(req: Request) {
  const me = await currentPlayer();
  if (!me) return json({ error: "Entre para atualizar notificações." }, 401);
  const body = await req.json().catch(() => null) as { action?: string; id?: number } | null;
  if (!body) return json({ error: "JSON inválido." }, 400);
  const now = Date.now();

  if (body.action === "read") {
    const id = Number(body.id);
    if (!Number.isSafeInteger(id) || id < 1) return json({ error: "Notificação inválida." }, 400);
    await db.update(notifications).set({ readAt: now }).where(and(
      eq(notifications.id, id), eq(notifications.recipientId, me.id), isNull(notifications.readAt),
    ));
    return json({ ok: true });
  }
  if (body.action === "read-all") {
    await db.update(notifications).set({ readAt: now }).where(and(
      eq(notifications.recipientId, me.id), isNull(notifications.readAt),
    ));
    return json({ ok: true });
  }
  return json({ error: "Ação desconhecida." }, 400);
}
