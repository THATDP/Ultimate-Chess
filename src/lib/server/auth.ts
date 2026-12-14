import { cookies } from "next/headers";
import crypto from "node:crypto";
import { db } from "@/db";
import { players, sessions } from "@/db/schema";
import { eq } from "drizzle-orm";

export type Player = typeof players.$inferSelect;
const COOKIE = "uc_session";

export function hashPassword(pw: string, salt: string): string {
  return crypto.scryptSync(pw, salt, 32).toString("hex");
}
export const validName = (n: unknown): n is string => typeof n === "string" && /^[\p{L}\p{N}_.-]{3,20}$/u.test(n.trim());

export async function currentPlayer(): Promise<Player | null> {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  const rows = await db.select({ p: players }).from(sessions).innerJoin(players, eq(players.id, sessions.playerId)).where(eq(sessions.token, token)).limit(1);
  const p = rows[0]?.p ?? null;
  if (p) await db.update(players).set({ lastSeen: Date.now() }).where(eq(players.id, p.id));
  return p;
}

export async function startSession(playerId: number) {
  const token = crypto.randomBytes(24).toString("hex");
  await db.insert(sessions).values({ token, playerId, createdAt: Date.now() });
  (await cookies()).set(COOKIE, token, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 30, secure: process.env.NODE_ENV === "production" });
}
export async function endSession() {
  const c = await cookies();
  const token = c.get(COOKIE)?.value;
  if (token) await db.delete(sessions).where(eq(sessions.token, token));
  c.delete(COOKIE);
}
export const pub = (p: Pick<Player, "id" | "name" | "elo" | "wins" | "losses" | "draws" | "xp" | "guest">) => ({
  id: p.id,
  name: p.name,
  elo: p.elo,
  wins: p.wins,
  losses: p.losses,
  draws: p.draws,
  xp: p.xp,
  guest: p.guest,
});
export const clean = (s: unknown, max: number) => String(s ?? "").replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, max);
export const json = (data: unknown, status = 200) => Response.json(data, { status });
