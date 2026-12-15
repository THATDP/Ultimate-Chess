import { headers } from "next/headers";
import { createClient } from "@supabase/supabase-js";
import { db } from "@/db";
import { players } from "@/db/schema";
import { eq, lte, and } from "drizzle-orm";

export type Player = typeof players.$inferSelect;

export const validName = (n: unknown): n is string => typeof n === "string" && /^[\p{L}\p{N}_.-]{3,20}$/u.test(n.trim());

/** Resolve the Supabase Auth JWT into this app's persistent numeric player profile. */
export async function currentPlayer(): Promise<Player | null> {
  const authorization = (await headers()).get("authorization") ?? "";
  const match = authorization.match(/^Bearer\s+(.+)$/i);
  const token = match?.[1];
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!token || !url || !key) return null;

  const client = createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data, error } = await client.auth.getUser(token);
  if (error || !data.user) return null;

  const rows = await db.select().from(players).where(eq(players.authUserId, data.user.id)).limit(1);
  const player = rows[0] ?? null;
  if (!player || player.guest) return null;
  const seenAt = Date.now();
  if (player.lastSeen <= seenAt - 20_000) {
    await db.update(players).set({ lastSeen: seenAt }).where(and(eq(players.id, player.id), lte(players.lastSeen, seenAt - 20_000)));
  }
  return player;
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
