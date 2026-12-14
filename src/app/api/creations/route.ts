import { db } from "@/db";
import { creations } from "@/db/schema";
import { desc, eq, sql } from "drizzle-orm";
import { currentPlayer, json, clean } from "@/lib/server/auth";
import { configFor } from "@/lib/variants";

export const dynamic = "force-dynamic";

export async function GET() {
  const rows = await db.select().from(creations).orderBy(desc(creations.likes), desc(creations.id)).limit(40);
  return json({ creations: rows });
}

export async function POST(req: Request) {
  const me = await currentPlayer();
  if (!me) return json({ error: "Entre para compartilhar." }, 401);
  let b: { action?: string; id?: number; name?: string; data?: string; kind?: string };
  try {
    b = await req.json();
  } catch {
    return json({ error: "JSON inválido" }, 400);
  }
  if (b.action === "like") {
    await db.update(creations).set({ likes: sql`${creations.likes} + 1` }).where(eq(creations.id, Number(b.id)));
    return json({ ok: true });
  }
  const data = String(b.data || "");
  if (data.length > 1200 || !data.startsWith("custom:")) return json({ error: "Criação inválida ou grande demais." }, 400);
  try {
    configFor(data);
  } catch {
    return json({ error: "Criação inválida." }, 400);
  }
  const r = await db.insert(creations).values({ name: clean(b.name, 40) || "Sem nome", authorId: me.id, authorName: me.name, kind: "variant", data, createdAt: Date.now() }).returning();
  return json({ id: r[0].id });
}
