import { createClient } from "npm:@supabase/supabase-js@2";
import { API_METHODS, preflightResponse, withCors } from "../_shared/cors.ts";
import { canAccessGame, newGameCode } from "../../../src/lib/game-access.ts";
import { makeGame } from "../../../src/lib/game.ts";
import { configFor, variantTitle } from "../../../src/lib/variants.ts";

type MoveRec = { san: string; from?: string; to: string; promo?: string; drop?: string; fen: string };
type PlayerRow = {
  id: number; auth_user_id: string; name: string; guest: boolean; elo: number;
  wins: number; losses: number; draws: number; xp: number; last_seen: number; created_at: number;
};
type GameRow = {
  id: number; code: string; variant: string; white_id: number | null; black_id: number | null;
  invitee_id: number | null; creator_id: number; start_fen: string; fen: string; moves: MoveRec[];
  status: string; result: string; reason: string; time_base: number; inc: number; white_ms: number;
  black_ms: number; last_move_at: number; draw_offer: string | null; is_public: boolean;
  rated: boolean; tournament_id: number | null; created_at: number;
};
type TournamentRow = {
  id: number; name: string; format: string; variant: string; time_base: number; inc: number;
  status: string; creator_id: number; round: number; max_rounds: number; winner_id: number | null;
  season: number; created_at: number;
};

const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? Deno.env.get("NEXT_PUBLIC_SUPABASE_URL") ?? "";
const publishableKey = Deno.env.get("SUPABASE_ANON_KEY") ?? Deno.env.get("SUPABASE_PUBLISHABLE_KEY") ?? "";
const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
let admin: ReturnType<typeof createClient> | null = null;

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
}

function database() {
  if (!supabaseUrl || !serviceRoleKey) throw new Error("Supabase Edge Function service configuration is missing.");
  admin ??= createClient(supabaseUrl, serviceRoleKey, { auth: { autoRefreshToken: false, persistSession: false } });
  return admin;
}

function unwrap<T>(result: { data: T | null; error: unknown }): T | null {
  if (result.error) throw result.error;
  return result.data;
}

function pub(p: PlayerRow) {
  return { id: p.id, name: p.name, elo: p.elo, wins: p.wins, losses: p.losses, draws: p.draws, xp: p.xp, guest: p.guest };
}

function clean(value: unknown, max: number) {
  return String(value ?? "").replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, max);
}

const newCode = newGameCode;

function validVariant(variant: string) {
  try {
    if (variant === "standard") return true;
    if (variant.length > 900) return false;
    const cfg = configFor(variant);
    makeGame(variant);
    return cfg.w <= 16 && cfg.h <= 16;
  } catch {
    return false;
  }
}

function startFenFor(variant: string) {
  return makeGame(variant).fen();
}

async function currentPlayer(req: Request): Promise<PlayerRow | null> {
  const match = req.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i);
  const token = match?.[1];
  if (!token || !supabaseUrl || !publishableKey) return null;
  const authClient = createClient(supabaseUrl, publishableKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data: authData, error: authError } = await authClient.auth.getUser(token);
  if (authError || !authData.user) return null;

  const db = database();
  const player = unwrap(await db.from("players").select("*").eq("auth_user_id", authData.user.id).maybeSingle()) as PlayerRow | null;
  // Legacy anonymous accounts may retain a session; guest play is local-only now.
  if (!player || player.guest) return null;
  const lastSeen = Date.now();
  const { error } = await db.from("players").update({ last_seen: lastSeen }).eq("id", player.id);
  if (error) throw error;
  return { ...player, last_seen: lastSeen };
}

async function onePlayer(id: number | null) {
  if (!id) return null;
  return unwrap(await database().from("players").select("id,name,elo,guest").eq("id", id).maybeSingle());
}

function remaining(row: GameRow, now = Date.now()) {
  let w = row.white_ms;
  let b = row.black_ms;
  if (row.time_base > 0 && row.status === "active" && row.moves.length >= 2) {
    const elapsed = now - row.last_move_at;
    if (row.fen.split(/\s+/)[1] === "b") b -= elapsed;
    else w -= elapsed;
  }
  return { w, b };
}

async function finishGame(row: GameRow, result: string, reason: string): Promise<GameRow> {
  if (row.status === "finished") return row;
  const db = database();
  const updated = unwrap(await db.from("games")
    .update({ status: "finished", result, reason, draw_offer: null })
    .eq("id", row.id).eq("status", "active").select("*").maybeSingle()) as GameRow | null;
  if (!updated) {
    return (unwrap(await db.from("games").select("*").eq("id", row.id).maybeSingle()) as GameRow | null) ?? row;
  }

  if (updated.white_id && updated.black_id && updated.white_id !== updated.black_id) {
    const players = unwrap(await db.from("players").select("*").in("id", [updated.white_id, updated.black_id])) as PlayerRow[] | null;
    const white = players?.find((p) => p.id === updated.white_id);
    const black = players?.find((p) => p.id === updated.black_id);
    if (white && black) {
      const whiteScore = result === "1-0" ? 1 : result === "0-1" ? 0 : 0.5;
      const expectedWhite = 1 / (1 + Math.pow(10, (black.elo - white.elo) / 400));
      const ratingDelta = updated.rated ? Math.round(32 * (whiteScore - expectedWhite)) : 0;
      const { error: whiteError } = await db.from("players").update({
        elo: white.elo + ratingDelta,
        wins: white.wins + (whiteScore === 1 ? 1 : 0),
        losses: white.losses + (whiteScore === 0 ? 1 : 0),
        draws: white.draws + (whiteScore === 0.5 ? 1 : 0),
        xp: white.xp + (whiteScore === 1 ? 30 : whiteScore === 0.5 ? 15 : 8),
      }).eq("id", white.id);
      if (whiteError) throw whiteError;
      const { error: blackError } = await db.from("players").update({
        elo: black.elo - ratingDelta,
        wins: black.wins + (whiteScore === 0 ? 1 : 0),
        losses: black.losses + (whiteScore === 1 ? 1 : 0),
        draws: black.draws + (whiteScore === 0.5 ? 1 : 0),
        xp: black.xp + (whiteScore === 0 ? 30 : whiteScore === 0.5 ? 15 : 8),
      }).eq("id", black.id);
      if (blackError) throw blackError;
    }
  }
  if (updated.tournament_id) await onGameFinished(updated);
  return updated;
}

async function viewGame(code: string, meId: number | null, vkey: string) {
  const db = database();
  let row = unwrap(await db.from("games").select("*").eq("code", code).maybeSingle()) as GameRow | null;
  if (!row) return null;
  if (!canAccessGame({
    isPublic: row.is_public,
    creatorId: row.creator_id,
    whiteId: row.white_id,
    blackId: row.black_id,
    inviteeId: row.invitee_id,
  }, meId)) return null;
  const now = Date.now();
  if (row.status === "active" && row.time_base > 0) {
    const clock = remaining(row, now);
    if (clock.w <= 0) row = await finishGame(row, "0-1", "Tempo esgotado (Brancas)");
    else if (clock.b <= 0) row = await finishGame(row, "1-0", "Tempo esgotado (Pretas)");
  }

  if (vkey) {
    const { error } = await db.from("viewers").upsert({ code, vkey, ts: now }, { onConflict: "code,vkey" });
    if (error) throw error;
  }
  const viewers = unwrap(await db.from("viewers").select("code,vkey,ts").eq("code", code).gt("ts", now - 8000)) as { vkey: string; ts: number }[] | null;
  const [white, black] = await Promise.all([onePlayer(row.white_id), onePlayer(row.black_id)]);
  const messages = unwrap(await db.from("chat").select("id,name,text,created_at")
    .eq("scope", `game:${code}`).order("id", { ascending: false }).limit(60)) as { id: number; name: string; text: string; created_at: number }[] | null;
  const clocks = remaining(row, now);
  const spectatorCount = (viewers ?? []).filter((viewer) => viewer.vkey !== `p${row?.white_id}` && viewer.vkey !== `p${row?.black_id}`).length;
  return {
    code: row.code,
    variant: row.variant,
    fen: row.fen,
    startFen: row.start_fen,
    moves: row.moves,
    status: row.status,
    result: row.result,
    reason: row.reason,
    white,
    black,
    me: meId && row.white_id === meId ? "w" : meId && row.black_id === meId ? "b" : null,
    whiteMs: Math.max(0, clocks.w),
    blackMs: Math.max(0, clocks.b),
    timeBase: row.time_base,
    inc: row.inc,
    drawOffer: row.draw_offer,
    rated: row.rated,
    isPublic: row.is_public,
    inviteeId: row.invitee_id,
    creatorId: row.creator_id,
    tournamentId: row.tournament_id,
    spectators: Math.max(0, spectatorCount),
    watching: (viewers ?? []).length,
    chat: (messages ?? []).reverse().map((message) => ({ id: message.id, name: message.name, text: message.text, at: message.created_at })),
    now,
  };
}

async function applyServerMove(row: GameRow, color: "w" | "b", move: { from?: string; to: string; promo?: string; drop?: string }) {
  const game = makeGame(row.variant, row.start_fen);
  for (const previous of row.moves) game.play({ from: previous.from, to: previous.to, promo: previous.promo, drop: previous.drop });
  if (game.turn() !== color) return { error: "Não é a sua vez." };
  const played = game.play(move);
  if (!played) return { error: "Lance ilegal." };

  const now = Date.now();
  let whiteMs = row.white_ms;
  let blackMs = row.black_ms;
  if (row.time_base > 0) {
    if (row.moves.length >= 2) {
      const elapsed = now - row.last_move_at;
      if (color === "w") whiteMs -= elapsed;
      else blackMs -= elapsed;
      if ((color === "w" ? whiteMs : blackMs) <= 0) {
        const finished = await finishGame(row, color === "w" ? "0-1" : "1-0", "Tempo esgotado");
        return { game: finished, timeout: true };
      }
    }
    if (color === "w") whiteMs += row.inc;
    else blackMs += row.inc;
  }

  const moveRecord: MoveRec = {
    san: played.san,
    from: played.from,
    to: played.to,
    promo: played.promo,
    drop: played.drop,
    fen: game.fen(),
  };
  const moves = [...row.moves, moveRecord];
  const updated = unwrap(await database().from("games").update({
    moves,
    fen: game.fen(),
    white_ms: whiteMs,
    black_ms: blackMs,
    last_move_at: now,
    draw_offer: null,
  }).eq("id", row.id).eq("status", "active").eq("fen", row.fen).select("*").maybeSingle()) as GameRow | null;
  if (!updated) return { error: "A posição mudou. Tente novamente." };
  const state = game.status();
  if (state.over) await finishGame(updated, state.result, state.reason);
  return { ok: true };
}

async function gamesList(req: Request, me: PlayerRow | null) {
  const db = database();
  const url = new URL(req.url);
  const view = url.searchParams.get("view") || "public";
  const names = unwrap(await db.from("players").select("id,name,elo")) as { id: number; name: string; elo: number }[] | null;
  const playersById = new Map((names ?? []).map((player) => [player.id, player]));
  const brief = (game: GameRow) => ({
    code: game.code,
    variant: game.variant,
    title: variantTitle(game.variant),
    status: game.status,
    result: game.result,
    reason: game.reason,
    moves: game.moves.length,
    timeBase: game.time_base,
    inc: game.inc,
    rated: game.rated,
    createdAt: game.created_at,
    tournamentId: game.tournament_id,
    white: game.white_id ? playersById.get(game.white_id) ?? null : null,
    black: game.black_id ? playersById.get(game.black_id) ?? null : null,
    creatorId: game.creator_id,
    inviteeId: game.invitee_id,
  });
  if (view === "mine") {
    if (!me) return json({ games: [] });
    const rows = unwrap(await db.from("games").select("*")
      .or(`white_id.eq.${me.id},black_id.eq.${me.id},creator_id.eq.${me.id}`)
      .order("id", { ascending: false }).limit(40)) as GameRow[] | null;
    return json({ games: (rows ?? []).map(brief) });
  }
  const [open, live, finished] = await Promise.all([
    db.from("games").select("*").eq("status", "waiting").eq("is_public", true).order("id", { ascending: false }).limit(20),
    db.from("games").select("*").eq("status", "active").eq("is_public", true).order("id", { ascending: false }).limit(20),
    db.from("games").select("*").eq("status", "finished").eq("is_public", true).order("id", { ascending: false }).limit(15),
  ]);
  const openRows = unwrap(open) as GameRow[] | null;
  const liveRows = unwrap(live) as GameRow[] | null;
  const finishedRows = unwrap(finished) as GameRow[] | null;
  return json({ open: (openRows ?? []).map(brief), live: (liveRows ?? []).map(brief), finished: (finishedRows ?? []).map(brief) });
}

async function createGame(req: Request, me: PlayerRow | null) {
  if (!me) return json({ error: "Entre com uma conta para jogar online." }, 401);
  const body = await req.json().catch(() => null) as { variant?: string; minutes?: number; inc?: number; color?: string; isPublic?: boolean; rated?: boolean; inviteeId?: number } | null;
  if (!body) return json({ error: "JSON inválido" }, 400);
  const variant = String(body.variant || "standard");
  if (!validVariant(variant)) return json({ error: "Variante inválida." }, 400);
  const minutes = Math.max(0, Math.min(180, Number(body.minutes) || 0));
  const increment = Math.max(0, Math.min(60, Number(body.inc) || 0));
  const timeBase = Math.round(minutes * 60000);
  const color = body.color === "w" || body.color === "b" ? body.color : Math.random() < 0.5 ? "w" : "b";
  const fen = startFenFor(variant);
  const code = newCode();
  const inviteeId = body.inviteeId && Number.isInteger(body.inviteeId) ? body.inviteeId : null;
  const { error } = await database().from("games").insert({
    code, variant, white_id: color === "w" ? me.id : null, black_id: color === "b" ? me.id : null,
    creator_id: me.id, invitee_id: inviteeId, start_fen: fen, fen, moves: [], status: "waiting",
    time_base: timeBase, inc: increment * 1000, white_ms: timeBase, black_ms: timeBase,
    is_public: inviteeId ? false : body.isPublic !== false,
    rated: !!body.rated && !me.guest, created_at: Date.now(),
  });
  if (error) throw error;
  return json({ code });
}

async function gameRoute(req: Request, code: string, me: PlayerRow | null) {
  const db = database();
  const normalizedCode = code.toUpperCase();
  if (req.method === "GET") {
    const url = new URL(req.url);
    const viewer = url.searchParams.get("v") || "";
    const vkey = me ? `p${me.id}` : `a${viewer.slice(0, 16).replace(/[^\w]/g, "")}`;
    const view = await viewGame(normalizedCode, me?.id ?? null, vkey);
    return view ? json(view) : json({ error: "Partida não encontrada." }, 404);
  }
  if (req.method !== "POST") return json({ error: "Método não permitido." }, 405);
  if (!me) return json({ error: "Entre com uma conta para jogar online." }, 401);
  const body = await req.json().catch(() => null) as { action?: string; from?: string; to?: string; promo?: string; drop?: string; text?: string } | null;
  if (!body) return json({ error: "JSON inválido" }, 400);
  const row = unwrap(await db.from("games").select("*").eq("code", normalizedCode).maybeSingle()) as GameRow | null;
  if (!row) return json({ error: "Partida não encontrada." }, 404);
  if (!canAccessGame({
    isPublic: row.is_public,
    creatorId: row.creator_id,
    whiteId: row.white_id,
    blackId: row.black_id,
    inviteeId: row.invitee_id,
  }, me.id)) return json({ error: "Partida não encontrada." }, 404);
  const color = row.white_id === me.id ? "w" : row.black_id === me.id ? "b" : null;

  if (body.action === "chat") {
    const text = clean(body.text, 200);
    if (!text) return json({ error: "Mensagem vazia" }, 400);
    const { error } = await db.from("chat").insert({ scope: `game:${normalizedCode}`, player_id: me.id, name: me.name, text, created_at: Date.now() });
    if (error) throw error;
    return json({ ok: true });
  }
  if (body.action === "join") {
    if (row.status !== "waiting") return json({ error: "A partida já começou." }, 409);
    if (row.creator_id === me.id) return json({ error: "Você criou esta partida; aguarde um adversário." }, 400);
    if (row.invitee_id && row.invitee_id !== me.id) return json({ error: "Convite destinado a outro jogador." }, 403);
    const side = row.white_id ? "black_id" : "white_id";
    let query = db.from("games").update({ [side]: me.id, status: "active", last_move_at: Date.now(), rated: row.rated && !me.guest })
      .eq("id", row.id).eq("status", "waiting").select("id");
    query = query.is(side, null);
    const joined = unwrap(await query.maybeSingle());
    return joined ? json({ ok: true, joined: true }) : json({ error: "A partida já começou." }, 409);
  }
  if (body.action === "cancel") {
    if (row.status === "waiting" && row.creator_id === me.id) {
      const { error } = await db.from("games").delete().eq("id", row.id);
      if (error) throw error;
      return json({ ok: true });
    }
    return json({ error: "Não é possível cancelar." }, 400);
  }
  if (!color) return json({ error: "Você não é jogador desta partida." }, 403);
  if (row.status !== "active") return json({ error: "A partida não está ativa." }, 409);

  if (body.action === "move") {
    if (!body.to || typeof body.to !== "string" || !/^[a-p]\d{1,2}$/.test(body.to)) return json({ error: "Lance inválido." }, 400);
    const result = await applyServerMove(row, color, { from: body.from, to: body.to, promo: body.promo, drop: body.drop });
    return "error" in result && result.error ? json({ error: result.error }, 400) : json({ ok: true });
  }
  if (body.action === "resign") {
    await finishGame(row, color === "w" ? "0-1" : "1-0", "Abandono");
    return json({ ok: true });
  }
  if (body.action === "abort") {
    if (row.moves.length >= 2) return json({ error: "Só é possível abortar antes do 2º lance." }, 400);
    const { error } = await db.from("games").update({ status: "finished", result: "*", reason: "Partida abortada" }).eq("id", row.id);
    if (error) throw error;
    return json({ ok: true });
  }
  if (body.action === "draw") {
    if (row.draw_offer && row.draw_offer !== color) {
      await finishGame(row, "1/2-1/2", "Empate por acordo");
      return json({ ok: true });
    }
    const { error } = await db.from("games").update({ draw_offer: color }).eq("id", row.id);
    if (error) throw error;
    return json({ ok: true });
  }
  if (body.action === "decline") {
    const { error } = await db.from("games").update({ draw_offer: null }).eq("id", row.id);
    if (error) throw error;
    return json({ ok: true });
  }
  return json({ error: "Ação desconhecida" }, 400);
}

async function socialGet(me: PlayerRow | null) {
  const db = database();
  const now = Date.now();
  const board = unwrap(await db.from("players").select("*").order("elo", { ascending: false }).limit(25)) as PlayerRow[] | null;
  const messages = unwrap(await db.from("chat").select("id,name,text,created_at").eq("scope", "global")
    .order("id", { ascending: false }).limit(60)) as { id: number; name: string; text: string; created_at: number }[] | null;
  const onlineResult = await db.from("players").select("id", { count: "exact", head: true }).gt("last_seen", now - 60000);
  if (onlineResult.error) throw onlineResult.error;
  const base = {
    leaderboard: (board ?? []).filter((p) => !p.guest || p.wins + p.losses + p.draws > 0).map((p) => ({ ...pub(p), online: now - p.last_seen < 60000 })),
    chat: (messages ?? []).reverse().map((m) => ({ id: m.id, name: m.name, text: m.text, at: m.created_at })),
    online: onlineResult.count ?? 0,
  };
  if (!me) return json({ ...base, friends: [], incoming: [], invites: [] });

  const relations = unwrap(await db.from("friends").select("*").or(`from_id.eq.${me.id},to_id.eq.${me.id}`)) as { id: number; from_id: number; to_id: number; status: string }[] | null;
  const ids = [...new Set((relations ?? []).map((rel) => rel.from_id === me.id ? rel.to_id : rel.from_id))];
  const friends = ids.length ? unwrap(await db.from("players").select("*").in("id", ids)) as PlayerRow[] | null : [];
  const friendList = (relations ?? []).map((rel) => {
    const other = (friends ?? []).find((p) => p.id === (rel.from_id === me.id ? rel.to_id : rel.from_id));
    return {
      relId: rel.id,
      status: rel.status === "accepted" ? "friend" : rel.from_id === me.id ? "outgoing" : "incoming",
      player: other ? { ...pub(other), online: now - other.last_seen < 60000 } : null,
    };
  });
  const invites = unwrap(await db.from("games").select("*").eq("invitee_id", me.id).eq("status", "waiting")
    .order("id", { ascending: false }).limit(10)) as GameRow[] | null;
  const inviteList = await Promise.all((invites ?? []).map(async (game) => {
    const creator = await onePlayer(game.creator_id);
    return { code: game.code, from: creator?.name ?? "?", title: variantTitle(game.variant), minutes: game.time_base / 60000, inc: game.inc / 1000 };
  }));
  return json({ ...base, friends: friendList.filter((f) => f.status === "friend" || f.status === "outgoing"), incoming: friendList.filter((f) => f.status === "incoming"), invites: inviteList });
}

async function socialPost(req: Request, me: PlayerRow | null) {
  if (!me) return json({ error: "Entre para usar a comunidade." }, 401);
  const body = await req.json().catch(() => null) as { action?: string; name?: string; relId?: number; text?: string; friendId?: number; variant?: string; minutes?: number; inc?: number } | null;
  if (!body) return json({ error: "JSON inválido" }, 400);
  const db = database();
  if (body.action === "chat") {
    const text = clean(body.text, 240);
    if (!text) return json({ error: "Mensagem vazia" }, 400);
    const { error } = await db.from("chat").insert({ scope: "global", player_id: me.id, name: me.name, text, created_at: Date.now() });
    if (error) throw error;
    return json({ ok: true });
  }
  if (body.action === "add") {
    const name = clean(body.name, 20);
    const target = unwrap(await db.from("players").select("*").eq("name", name).maybeSingle()) as PlayerRow | null;
    if (!target) return json({ error: "Jogador não encontrado." }, 404);
    if (target.id === me.id) return json({ error: "Você não pode adicionar a si mesmo." }, 400);
    const relation = unwrap(await db.from("friends").select("*")
      .or(`and(from_id.eq.${me.id},to_id.eq.${target.id}),and(from_id.eq.${target.id},to_id.eq.${me.id})`).maybeSingle()) as { id: number; from_id: number; to_id: number; status: string } | null;
    if (relation) {
      if (relation.status === "pending" && relation.to_id === me.id) {
        const { error } = await db.from("friends").update({ status: "accepted" }).eq("id", relation.id);
        if (error) throw error;
      }
      return json({ ok: true });
    }
    const { error } = await db.from("friends").insert({ from_id: me.id, to_id: target.id });
    if (error?.code === "23505") return json({ ok: true });
    if (error) throw error;
    return json({ ok: true });
  }
  if (body.action === "accept" || body.action === "remove") {
    const relation = unwrap(await db.from("friends").select("*").eq("id", Number(body.relId)).maybeSingle()) as { id: number; from_id: number; to_id: number; status: string } | null;
    if (!relation || (relation.from_id !== me.id && relation.to_id !== me.id)) return json({ error: "Relação não encontrada." }, 404);
    if (body.action === "accept") {
      if (relation.to_id !== me.id) return json({ error: "Somente o destinatário aceita." }, 403);
      const { error } = await db.from("friends").update({ status: "accepted" }).eq("id", relation.id);
      if (error) throw error;
    } else {
      const { error } = await db.from("friends").delete().eq("id", relation.id);
      if (error) throw error;
    }
    return json({ ok: true });
  }
  if (body.action === "challenge") {
    const friendId = Number(body.friendId);
    const relation = unwrap(await db.from("friends").select("id").eq("status", "accepted")
      .or(`and(from_id.eq.${me.id},to_id.eq.${friendId}),and(from_id.eq.${friendId},to_id.eq.${me.id})`).maybeSingle());
    if (!relation) return json({ error: "Você só pode desafiar amigos." }, 403);
    const variant = String(body.variant || "standard");
    if (!validVariant(variant)) return json({ error: "Variante inválida." }, 400);
    const timeBase = Math.round(Math.max(0, Math.min(180, Number(body.minutes) || 0)) * 60000);
    const fen = startFenFor(variant);
    const code = newCode();
    const white = Math.random() < 0.5;
    const { error } = await db.from("games").insert({
      code, variant, white_id: white ? me.id : null, black_id: white ? null : me.id,
      creator_id: me.id, invitee_id: friendId, start_fen: fen, fen, moves: [], status: "waiting",
      time_base: timeBase, inc: Math.max(0, Math.min(60, Number(body.inc) || 0)) * 1000,
      white_ms: timeBase, black_ms: timeBase, is_public: false, rated: false, created_at: Date.now(),
    });
    if (error) throw error;
    return json({ code });
  }
  return json({ error: "Ação desconhecida" }, 400);
}

function creationRow(row: { id: number; name: string; author_id: number; author_name: string; kind: string; data: string; likes: number; created_at: number }) {
  return { id: row.id, name: row.name, authorId: row.author_id, authorName: row.author_name, kind: row.kind, data: row.data, likes: row.likes, createdAt: row.created_at };
}

async function creationsRoute(req: Request, me: PlayerRow | null) {
  const db = database();
  if (req.method === "GET") {
    const rows = unwrap(await db.from("creations").select("*").order("likes", { ascending: false }).order("id", { ascending: false }).limit(40)) as Parameters<typeof creationRow>[0][] | null;
    return json({ creations: (rows ?? []).map(creationRow) });
  }
  if (req.method !== "POST") return json({ error: "Método não permitido." }, 405);
  if (!me) return json({ error: "Entre para compartilhar." }, 401);
  const body = await req.json().catch(() => null) as { action?: string; id?: number; name?: string; data?: string } | null;
  if (!body) return json({ error: "JSON inválido" }, 400);
  if (body.action === "like") {
    const row = unwrap(await db.from("creations").select("likes").eq("id", Number(body.id)).maybeSingle()) as { likes: number } | null;
    if (!row) return json({ error: "Criação não encontrada." }, 404);
    const { error } = await db.from("creations").update({ likes: row.likes + 1 }).eq("id", Number(body.id));
    if (error) throw error;
    return json({ ok: true });
  }
  const data = String(body.data || "");
  if (data.length > 1200 || !data.startsWith("custom:")) return json({ error: "Criação inválida ou grande demais." }, 400);
  try {
    configFor(data);
  } catch {
    return json({ error: "Criação inválida." }, 400);
  }
  const row = unwrap(await db.from("creations").insert({
    name: clean(body.name, 40) || "Sem nome", author_id: me.id, author_name: me.name,
    kind: "variant", data, created_at: Date.now(),
  }).select("id").single()) as { id: number };
  return json({ id: row.id });
}

function tournamentRow(row: TournamentRow) {
  return {
    id: row.id, name: row.name, format: row.format, variant: row.variant, timeBase: row.time_base,
    inc: row.inc, status: row.status, creatorId: row.creator_id, round: row.round,
    maxRounds: row.max_rounds, winnerId: row.winner_id, season: row.season, createdAt: row.created_at,
  };
}

async function tournamentsGet() {
  const db = database();
  const tournaments = unwrap(await db.from("tournaments").select("*").order("id", { ascending: false }).limit(30)) as TournamentRow[] | null;
  const tournamentPlayers = unwrap(await db.from("tournament_players").select("*")) as { id: number; tid: number; player_id: number; score: number; eliminated: boolean; had_bye: boolean }[] | null;
  const players = unwrap(await db.from("players").select("id,name")) as { id: number; name: string }[] | null;
  const names = new Map((players ?? []).map((p) => [p.id, p.name]));
  const ranking = [...(tournamentPlayers ?? []).reduce((scores, player) => scores.set(player.player_id, (scores.get(player.player_id) ?? 0) + player.score), new Map<number, number>())]
    .map(([id, pts]) => ({ name: names.get(id) ?? "?", pts }))
    .sort((a, b) => b.pts - a.pts).slice(0, 10);
  return json({
    tournaments: (tournaments ?? []).map((row) => ({ ...tournamentRow(row), players: (tournamentPlayers ?? []).filter((p) => p.tid === row.id).length, winner: row.winner_id ? names.get(row.winner_id) ?? null : null })),
    ranking,
  });
}

async function createTournament(req: Request, me: PlayerRow | null) {
  if (!me) return json({ error: "Entre para criar torneios." }, 401);
  const body = await req.json().catch(() => null) as { name?: string; format?: string; variant?: string; minutes?: number; inc?: number } | null;
  if (!body) return json({ error: "JSON inválido" }, 400);
  const name = clean(body.name, 40) || "Torneio";
  const variant = String(body.variant || "standard");
  if (!validVariant(variant)) return json({ error: "Variante inválida." }, 400);
  const format = body.format === "swiss" ? "swiss" : "elim";
  const tournament = unwrap(await database().from("tournaments").insert({
    name, format, variant, time_base: Math.round(Math.max(1, Math.min(60, Number(body.minutes) || 5)) * 60000),
    inc: Math.max(0, Math.min(30, Number(body.inc) || 0)) * 1000, creator_id: me.id, created_at: Date.now(),
  }).select("id").single()) as { id: number };
  const { error } = await database().from("tournament_players").insert({ tid: tournament.id, player_id: me.id });
  if (error) throw error;
  return json({ id: tournament.id });
}

async function createMatchGame(tournament: TournamentRow, whiteId: number, blackId: number) {
  const code = newCode();
  const fen = startFenFor(tournament.variant);
  const now = Date.now();
  const { error } = await database().from("games").insert({
    code, variant: tournament.variant, white_id: whiteId, black_id: blackId, creator_id: whiteId,
    start_fen: fen, fen, moves: [], status: "active", time_base: tournament.time_base,
    inc: tournament.inc, white_ms: tournament.time_base, black_ms: tournament.time_base,
    last_move_at: now, is_public: true, rated: true, tournament_id: tournament.id, created_at: now,
  });
  if (error) throw error;
  return code;
}

function shuffle<T>(items: T[]) {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

async function startRound(tournamentId: number) {
  const db = database();
  const tournament = unwrap(await db.from("tournaments").select("*").eq("id", tournamentId).maybeSingle()) as TournamentRow | null;
  if (!tournament) return;
  const round = tournament.round + 1;
  const players = unwrap(await db.from("tournament_players").select("*").eq("tid", tournamentId)) as { id: number; player_id: number; score: number; eliminated: boolean; had_bye: boolean }[] | null;
  const eloRows = unwrap(await db.from("players").select("id,elo")) as { id: number; elo: number }[] | null;
  const elos = new Map((eloRows ?? []).map((player) => [player.id, player.elo]));
  let pool = (players ?? []).filter((player) => !player.eliminated);
  const pairs: [number, number | null][] = [];

  if (tournament.format === "elim") {
    pool = shuffle(pool);
    for (let i = 0; i < pool.length; i += 2) pairs.push([pool[i].player_id, pool[i + 1]?.player_id ?? null]);
  } else {
    const previous = unwrap(await db.from("tournament_matches").select("white_id,black_id").eq("tid", tournamentId)) as { white_id: number; black_id: number | null }[] | null;
    const met = new Set((previous ?? []).filter((match) => match.black_id !== null).map((match) => [match.white_id, match.black_id].sort((a, b) => a - b).join("-")));
    pool.sort((a, b) => b.score - a.score || (elos.get(b.player_id) ?? 0) - (elos.get(a.player_id) ?? 0));
    let rest = [...pool];
    if (rest.length % 2) {
      const candidate = [...rest].reverse().find((player) => !player.had_bye) ?? rest[rest.length - 1];
      rest = rest.filter((player) => player.id !== candidate.id);
      pairs.push([candidate.player_id, null]);
      const { error } = await db.from("tournament_players").update({ had_bye: true }).eq("id", candidate.id);
      if (error) throw error;
    }
    while (rest.length) {
      const first = rest.shift()!;
      let index = rest.findIndex((second) => !met.has([first.player_id, second.player_id].sort((a, b) => a - b).join("-")));
      if (index < 0) index = 0;
      const [second] = rest.splice(index, 1);
      pairs.push([first.player_id, second.player_id]);
    }
  }

  const { error: updateError } = await db.from("tournaments").update({ round, status: "running" }).eq("id", tournamentId);
  if (updateError) throw updateError;
  for (const [first, second] of pairs) {
    if (second === null) {
      const { error: matchError } = await db.from("tournament_matches").insert({ tid: tournamentId, round, white_id: first, black_id: null, result: "1-0" });
      if (matchError) throw matchError;
      const current = (players ?? []).find((player) => player.player_id === first);
      const { error } = await db.from("tournament_players").update({ score: (current?.score ?? 0) + 1 }).eq("tid", tournamentId).eq("player_id", first);
      if (error) throw error;
      continue;
    }
    const [white, black] = Math.random() < 0.5 ? [first, second] : [second, first];
    const code = await createMatchGame(tournament, white, black);
    const { error } = await db.from("tournament_matches").insert({ tid: tournamentId, round, white_id: white, black_id: black, game_code: code });
    if (error) throw error;
  }
  await checkRound(tournamentId);
}

async function checkRound(tournamentId: number) {
  const db = database();
  const tournament = unwrap(await db.from("tournaments").select("*").eq("id", tournamentId).maybeSingle()) as TournamentRow | null;
  if (!tournament || tournament.status === "finished") return;
  const matches = unwrap(await db.from("tournament_matches").select("*").eq("tid", tournamentId).eq("round", tournament.round)) as { result: string }[] | null;
  if ((matches ?? []).some((match) => match.result === "*")) return;
  const players = unwrap(await db.from("tournament_players").select("*").eq("tid", tournamentId)) as { player_id: number; score: number; eliminated: boolean }[] | null;
  const alive = (players ?? []).filter((player) => !player.eliminated);
  const finish = async (winnerId: number | null) => {
    const { error } = await db.from("tournaments").update({ status: "finished", winner_id: winnerId }).eq("id", tournamentId);
    if (error) throw error;
    if (winnerId) {
      const winner = unwrap(await db.from("players").select("xp").eq("id", winnerId).maybeSingle()) as { xp: number } | null;
      if (winner) {
        const { error: xpError } = await db.from("players").update({ xp: winner.xp + 150 }).eq("id", winnerId);
        if (xpError) throw xpError;
      }
    }
  };
  if (tournament.format === "elim") {
    if (alive.length <= 1) return finish(alive[0]?.player_id ?? null);
    return startRound(tournamentId);
  }
  if (tournament.round >= tournament.max_rounds) {
    const elos = unwrap(await db.from("players").select("id,elo")) as { id: number; elo: number }[] | null;
    const eloMap = new Map((elos ?? []).map((player) => [player.id, player.elo]));
    const top = [...(players ?? [])].sort((a, b) => b.score - a.score || (eloMap.get(b.player_id) ?? 0) - (eloMap.get(a.player_id) ?? 0))[0];
    return finish(top?.player_id ?? null);
  }
  return startRound(tournamentId);
}

async function onGameFinished(game: GameRow) {
  if (!game.tournament_id || !game.code) return;
  const db = database();
  const match = unwrap(await db.from("tournament_matches").select("*").eq("tid", game.tournament_id).eq("game_code", game.code).maybeSingle()) as { id: number; tid: number; white_id: number; black_id: number | null; result: string } | null;
  if (!match || match.result !== "*") return;
  const result = game.result === "*" ? "1/2-1/2" : game.result;
  const { error: matchError } = await db.from("tournament_matches").update({ result }).eq("id", match.id);
  if (matchError) throw matchError;
  const tournament = unwrap(await db.from("tournaments").select("format").eq("id", game.tournament_id).maybeSingle()) as { format: string } | null;
  const addScore = async (playerId: number | null, value: number) => {
    if (!playerId) return;
    const player = unwrap(await db.from("tournament_players").select("id,score").eq("tid", game.tournament_id).eq("player_id", playerId).maybeSingle()) as { id: number; score: number } | null;
    if (!player) return;
    const { error } = await db.from("tournament_players").update({ score: player.score + value }).eq("id", player.id);
    if (error) throw error;
  };
  if (tournament?.format === "elim") {
    // Empate: critério Armageddon — as Pretas avançam.
    const winner = result === "1-0" ? match.white_id : match.black_id;
    const loser = winner === match.white_id ? match.black_id : match.white_id;
    await addScore(winner, 1);
    if (loser) {
      const { error } = await db.from("tournament_players").update({ eliminated: true }).eq("tid", game.tournament_id).eq("player_id", loser);
      if (error) throw error;
    }
  } else {
    await addScore(match.white_id, result === "1-0" ? 1 : result === "0-1" ? 0 : 0.5);
    await addScore(match.black_id, result === "0-1" ? 1 : result === "1-0" ? 0 : 0.5);
  }
  await checkRound(game.tournament_id);
}

async function tournamentsDelete(req: Request, me: PlayerRow | null) {
  if (!me) return json({ error: "Não autenticado" }, 401);
  const id = Number(new URL(req.url).searchParams.get("id"));
  const tournament = unwrap(await database().from("tournaments").select("*").eq("id", id).maybeSingle()) as TournamentRow | null;
  if (!tournament || tournament.creator_id !== me.id || tournament.status !== "open") return json({ error: "Não é possível excluir." }, 400);
  const { error: playersError } = await database().from("tournament_players").delete().eq("tid", id);
  if (playersError) throw playersError;
  const { error } = await database().from("tournaments").delete().eq("id", id);
  if (error) throw error;
  return json({ ok: true });
}

async function tournamentDetail(req: Request, id: number, me: PlayerRow | null) {
  const db = database();
  const tournament = unwrap(await db.from("tournaments").select("*").eq("id", id).maybeSingle()) as TournamentRow | null;
  if (!tournament) return json({ error: "Torneio não encontrado." }, 404);
  if (req.method === "GET") {
    const [participants, matches, players] = await Promise.all([
      db.from("tournament_players").select("*").eq("tid", id),
      db.from("tournament_matches").select("*").eq("tid", id),
      db.from("players").select("id,name,elo"),
    ]);
    const participantRows = unwrap(participants) as { id: number; tid: number; player_id: number; score: number; eliminated: boolean }[] | null;
    const matchRows = unwrap(matches) as { id: number; tid: number; round: number; white_id: number; black_id: number | null; game_code: string | null; result: string }[] | null;
    const playerRows = unwrap(players) as { id: number; name: string; elo: number }[] | null;
    const names = new Map((playerRows ?? []).map((player) => [player.id, player]));
    return json({
      tournament: { ...tournamentRow(tournament), title: variantTitle(tournament.variant), winner: tournament.winner_id ? names.get(tournament.winner_id)?.name ?? null : null },
      players: (participantRows ?? []).map((player) => ({ id: player.player_id, name: names.get(player.player_id)?.name, elo: names.get(player.player_id)?.elo, score: player.score, eliminated: player.eliminated })).sort((a, b) => b.score - a.score),
      matches: (matchRows ?? []).map((match) => ({
        id: match.id, tid: match.tid, round: match.round, whiteId: match.white_id, blackId: match.black_id,
        gameCode: match.game_code, result: match.result, white: names.get(match.white_id)?.name,
        black: match.black_id ? names.get(match.black_id)?.name ?? null : null,
      })).sort((a, b) => a.round - b.round || a.id - b.id),
      meId: me?.id ?? null,
    });
  }
  if (req.method !== "POST") return json({ error: "Método não permitido." }, 405);
  if (!me) return json({ error: "Entre para participar." }, 401);
  const body = await req.json().catch(() => ({})) as { action?: string };
  if (body.action === "join") {
    if (tournament.status !== "open") return json({ error: "Inscrições encerradas." }, 400);
    const { error } = await db.from("tournament_players").insert({ tid: id, player_id: me.id });
    if (error?.code === "23505") return json({ ok: true });
    if (error) throw error;
    return json({ ok: true });
  }
  if (body.action === "leave") {
    if (tournament.status !== "open") return json({ error: "Inscrições encerradas." }, 400);
    const { error } = await db.from("tournament_players").delete().eq("tid", id).eq("player_id", me.id);
    if (error) throw error;
    return json({ ok: true });
  }
  if (body.action === "start") {
    if (tournament.creator_id !== me.id) return json({ error: "Somente o criador inicia o torneio." }, 403);
    if (tournament.status !== "open") return json({ error: "Torneio já iniciado." }, 400);
    const participants = unwrap(await db.from("tournament_players").select("id").eq("tid", id)) as { id: number }[] | null;
    const count = participants?.length ?? 0;
    if (count < 2) return json({ error: "São necessários ao menos 2 jogadores." }, 400);
    const maxRounds = tournament.format === "swiss" ? Math.max(2, Math.ceil(Math.log2(count))) : Math.ceil(Math.log2(count));
    const { error } = await db.from("tournaments").update({ max_rounds: maxRounds }).eq("id", id);
    if (error) throw error;
    await startRound(id);
    return json({ ok: true });
  }
  return json({ error: "Ação desconhecida" }, 400);
}

async function tournamentsRoute(req: Request, me: PlayerRow | null) {
  if (req.method === "GET") return tournamentsGet();
  if (req.method === "POST") return createTournament(req, me);
  if (req.method === "DELETE") return tournamentsDelete(req, me);
  return json({ error: "Método não permitido." }, 405);
}

async function health() {
  const { error } = await database().from("players").select("id").limit(1);
  if (error) throw error;
  return json({ ok: true, provider: "supabase" });
}

function routePath(req: Request) {
  const pathname = new URL(req.url).pathname;
  const marker = "/ultimate-chess-api";
  const index = pathname.indexOf(marker);
  return index >= 0 ? pathname.slice(index + marker.length) || "/" : pathname;
}

async function route(req: Request): Promise<Response> {
  if (!supabaseUrl || !serviceRoleKey) return json({ error: "O backend Supabase ainda não está pronto." }, 503);
  const path = routePath(req);
  if (path === "/api/health" && req.method === "GET") return await health();
  if (path === "/api/auth") return json({ error: "Autenticação migrada para username-auth." }, 410);
  const me = await currentPlayer(req);
  if (path === "/api/games") {
    if (req.method === "GET") return await gamesList(req, me);
    if (req.method === "POST") return await createGame(req, me);
  }
  const gameMatch = path.match(/^\/api\/games\/([^/]+)$/);
  if (gameMatch) return await gameRoute(req, decodeURIComponent(gameMatch[1]), me);
  if (path === "/api/social") {
    if (req.method === "GET") return await socialGet(me);
    if (req.method === "POST") return await socialPost(req, me);
  }
  if (path === "/api/creations") return await creationsRoute(req, me);
  if (path === "/api/tournaments") return await tournamentsRoute(req, me);
  const tournamentMatch = path.match(/^\/api\/tournaments\/([^/]+)$/);
  if (tournamentMatch) return await tournamentDetail(req, Number(decodeURIComponent(tournamentMatch[1])), me);
  return json({ error: "Rota não encontrada." }, 404);
}

async function handler(req: Request): Promise<Response> {
  // Preflight is intentionally handled before routing, auth, session, or database access.
  if (req.method === "OPTIONS") return preflightResponse(req, API_METHODS);
  try {
    return withCors(req, await route(req), API_METHODS);
  } catch (error) {
    console.error("Ultimate Chess Edge API error:", error);
    return withCors(req, json({ error: "Erro interno do backend Supabase." }, 500), API_METHODS);
  }
}

Deno.serve(handler);
