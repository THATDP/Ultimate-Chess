import { db } from "@/db";
import { players } from "@/db/schema";
import { eq } from "drizzle-orm";
import crypto from "node:crypto";
import { currentPlayer, startSession, endSession, hashPassword, validName, pub, json } from "@/lib/server/auth";

export const dynamic = "force-dynamic";

export async function GET() {
  const me = await currentPlayer();
  return json({ me: me ? pub(me) : null });
}

export async function POST(req: Request) {
  let body: { action?: string; name?: string; password?: string };
  try {
    body = await req.json();
  } catch {
    return json({ error: "JSON inválido" }, 400);
  }
  const { action } = body;
  if (action === "logout") {
    await endSession();
    return json({ ok: true });
  }
  if (action === "guest") {
    const name = "Convidado" + crypto.randomInt(1000, 99999);
    const r = await db.insert(players).values({ name, guest: true, createdAt: Date.now() }).returning();
    await startSession(r[0].id);
    return json({ me: pub(r[0]) });
  }
  const name = (body.name ?? "").trim();
  const pw = body.password ?? "";
  if (!validName(name)) return json({ error: "Nome inválido: use 3–20 letras, números, _ . -" }, 400);
  if (pw.length < 6 || pw.length > 100) return json({ error: "A senha deve ter de 6 a 100 caracteres." }, 400);
  if (action === "register") {
    const exists = await db.select({ id: players.id }).from(players).where(eq(players.name, name)).limit(1);
    if (exists.length) return json({ error: "Esse nome já está em uso." }, 409);
    const salt = crypto.randomBytes(16).toString("hex");
    const r = await db.insert(players).values({ name, salt, passHash: hashPassword(pw, salt), createdAt: Date.now() }).returning();
    await startSession(r[0].id);
    return json({ me: pub(r[0]) });
  }
  if (action === "login") {
    const r = await db.select().from(players).where(eq(players.name, name)).limit(1);
    const p = r[0];
    if (!p || !p.salt || !p.passHash) return json({ error: "Usuário ou senha incorretos." }, 401);
    const a = Buffer.from(hashPassword(pw, p.salt), "hex");
    const b = Buffer.from(p.passHash, "hex");
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return json({ error: "Usuário ou senha incorretos." }, 401);
    await startSession(p.id);
    return json({ me: pub(p) });
  }
  return json({ error: "Ação desconhecida" }, 400);
}
