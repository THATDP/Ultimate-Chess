import { createClient } from "npm:@supabase/supabase-js@2";
import { API_METHODS, preflightResponse, withCors } from "../_shared/cors.ts";
import { canAccessGame, newGameCode } from "../../../src/lib/game-access.ts";
import { makeGame } from "../../../src/lib/game.ts";
import { configFor, variantTitle } from "../../../src/lib/variants.ts";
import { planTournamentRound } from "../../../src/lib/tournament-pairings.ts";
import { advanceClock, isUnjoinedRoomExpired, remainingClock, WAITING_ROOM_TTL_MS } from "../../../src/lib/game-lifecycle.ts";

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
  rated: boolean; tournament_id: number | null; revision: number; created_at: number;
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

function safeErrorMetadata(error: unknown) {
  const value = error && typeof error === "object" ? error as { name?: unknown; code?: unknown } : {};
  const name = typeof value.name === "string" && /^[A-Za-z][A-Za-z0-9]{0,39}$/.test(value.name)
    ? value.name
    : "UnknownError";
  const code = typeof value.code === "string" && /^[A-Z0-9_]{1,32}$/.test(value.code)
    ? value.code
    : undefined;
  return code ? { name, code } : { name };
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
  let persistedLastSeen = player.last_seen;
  const lastSeen = Date.now();
  if (player.last_seen <= lastSeen - 20_000) {
    const { data, error } = await db.from("players").update({ last_seen: lastSeen })
      .eq("id", player.id).lte("last_seen", lastSeen - 20_000).select("last_seen").maybeSingle();
    if (error) throw error;
    if (data) persistedLastSeen = data.last_seen;
  }
  return { ...player, last_seen: persistedLastSeen };
}

async function onePlayer(id: number | null) {
  if (!id) return null;
  return unwrap(await database().from("players").select("id,name,elo,guest").eq("id", id).maybeSingle());
}

async function gamePlayerProfiles(whiteId: number | null, blackId: number | null) {
  const ids = [...new Set([whiteId, blackId].filter((id): id is number => id !== null))];
  if (!ids.length) return [];
  return (unwrap(await database().from("players").select("id,name,elo,guest").in("id", ids)) as { id: number; name: string; elo: number; guest: boolean }[] | null) ?? [];
}

async function expireUnjoinedGames() {
  return unwrap(await database().rpc("expire_unjoined_games")) as number | null;
}

function remaining(row: GameRow, now = Date.now()) {
  return remainingClock({
    status: row.status,
    timeBase: row.time_base,
    fen: row.fen,
    whiteMs: row.white_ms,
    blackMs: row.black_ms,
    lastMoveAt: row.last_move_at,
  }, now);
}

async function finishGame(row: GameRow, result: string, reason: string): Promise<GameRow> {
  if (row.status === "finished") return row;
  const changed = unwrap(await database().rpc("finish_game", {
    p_game_id: row.id,
    p_expected_revision: row.revision,
    p_result: result,
    p_reason: reason,
  })) as boolean | null;
  if (!changed) {
    return (unwrap(await database().from("games").select("*").eq("id", row.id).maybeSingle()) as GameRow | null) ?? row;
  }

  const updated: GameRow = {
    ...row,
    status: "finished",
    result,
    reason,
    ...(reason.startsWith("Tempo esgotado") && result === "0-1" ? { white_ms: 0 } : {}),
    ...(reason.startsWith("Tempo esgotado") && result === "1-0" ? { black_ms: 0 } : {}),
    draw_offer: null,
    revision: row.revision + 1,
  };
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
  if (isUnjoinedRoomExpired({
    status: row.status, createdAt: row.created_at, whiteId: row.white_id, blackId: row.black_id, tournamentId: row.tournament_id,
  }, now)) {
    await expireUnjoinedGames();
    row = unwrap(await db.from("games").select("*").eq("code", code).maybeSingle()) as GameRow | null;
    if (!row) return null;
  }
  if (row.status === "active" && row.time_base > 0) {
    const clock = remaining(row, now);
    if (clock.w <= 0) row = await finishGame(row, "0-1", "Tempo esgotado (Brancas)");
    else if (clock.b <= 0) row = await finishGame(row, "1-0", "Tempo esgotado (Pretas)");
  }

  if (vkey) {
    const { error } = await db.from("viewers").upsert({ code, vkey, ts: now }, { onConflict: "code,vkey" });
    if (error) throw error;
  }
  const [viewerResult, profiles, messageResult] = await Promise.all([
    db.from("viewers").select("vkey").eq("code", code).gt("ts", now - 8000),
    gamePlayerProfiles(row.white_id, row.black_id),
    db.from("chat").select("id,name,text,created_at")
      .eq("scope", `game:${code}`).order("id", { ascending: false }).limit(60),
  ]);
  const viewers = unwrap(viewerResult) as { vkey: string }[] | null;
  const messages = unwrap(messageResult) as { id: number; name: string; text: string; created_at: number }[] | null;
  const profileById = new Map((profiles ?? []).map((profile) => [profile.id, profile]));
  const white = row.white_id ? profileById.get(row.white_id) ?? null : null;
  const black = row.black_id ? profileById.get(row.black_id) ?? null : null;
  const clocks = remaining(row, now);
  const spectatorCount = (viewers ?? []).filter((viewer) => viewer.vkey !== `p${row.white_id}` && viewer.vkey !== `p${row.black_id}`).length;
  return {
    code: row.code,
    variant: row.variant,
    fen: row.fen,
    startFen: row.start_fen,
    moves: row.moves.map(({ from, to, promo, drop }) => ({ from, to, promo, drop })),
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
    revision: row.revision,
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

  const now = Date.now();
  const clock = advanceClock({
    timeBase: row.time_base,
    incrementMs: row.inc,
    whiteMs: row.white_ms,
    blackMs: row.black_ms,
    lastMoveAt: row.last_move_at,
  }, color, now);
  if (clock.timedOut) {
    const timeoutResult = color === "w" ? "0-1" : "1-0";
    const finished = await finishGame(row, timeoutResult, "Tempo esgotado");
    return finished.status === "finished" && finished.result === timeoutResult && finished.reason.startsWith("Tempo esgotado")
      ? { game: finished, timeout: true }
      : { error: "A posição mudou; atualize antes de jogar." };
  }
  const played = game.play(move);
  if (!played) return { error: "Lance ilegal." };
  const { whiteMs, blackMs } = clock;

  const moveRecord: MoveRec = {
    san: played.san,
    from: played.from,
    to: played.to,
    promo: played.promo,
    drop: played.drop,
    fen: game.fen(),
  };
  const moves = [...row.moves, moveRecord];
  const state = game.status();
  const committed = unwrap(await database().rpc("commit_game_move", {
    p_game_id: row.id,
    p_expected_revision: row.revision,
    p_expected_fen: row.fen,
    p_moves: moves,
    p_fen: game.fen(),
    p_white_ms: whiteMs,
    p_black_ms: blackMs,
    p_last_move_at: now,
    p_result: state.over ? state.result : null,
    p_reason: state.over ? state.reason : null,
  })) as boolean | null;
  if (!committed) return { error: "A posição mudou. Tente novamente." };
  if (state.over && row.tournament_id) {
    const finished = unwrap(await database().from("games").select("*").eq("id", row.id).maybeSingle()) as GameRow | null;
    if (finished) await onGameFinished(finished);
  }
  return { ok: true };
}

type GameListRow = Pick<GameRow,
  "code" | "variant" | "status" | "result" | "reason" | "moves" | "time_base" | "inc" | "rated" |
  "created_at" | "tournament_id" | "white_id" | "black_id" | "creator_id" | "invitee_id"
>;

async function briefGames(rows: GameListRow[]) {
  const playerIds = [...new Set(rows.flatMap((game) => [game.white_id, game.black_id].filter((id): id is number => id !== null)))];
  const profiles = playerIds.length
    ? unwrap(await database().from("players").select("id,name,elo").in("id", playerIds)) as { id: number; name: string; elo: number }[] | null
    : [];
  const playersById = new Map((profiles ?? []).map((player) => [player.id, player]));
  return rows.map((game) => ({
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
  }));
}

async function gamesList(req: Request, me: PlayerRow | null) {
  const db = database();
  const url = new URL(req.url);
  const view = url.searchParams.get("view") || "public";
  await expireUnjoinedGames();
  const columns = "id,code,variant,status,result,reason,moves,time_base,inc,rated,created_at,tournament_id,white_id,black_id,creator_id,invitee_id";
  if (view === "mine") {
    if (!me) return json({ games: [] });
    const rows = unwrap(await db.from("games").select(columns)
      .or(`white_id.eq.${me.id},black_id.eq.${me.id},creator_id.eq.${me.id},invitee_id.eq.${me.id}`)
      .order("id", { ascending: false }).limit(40)) as GameListRow[] | null;
    return json({ games: await briefGames(rows ?? []) });
  }
  const [open, live, finished] = await Promise.all([
    db.from("games").select(columns).eq("status", "waiting").eq("is_public", true).order("id", { ascending: false }).limit(20),
    db.from("games").select(columns).eq("status", "active").eq("is_public", true).order("id", { ascending: false }).limit(20),
    db.from("games").select(columns).eq("status", "finished").eq("is_public", true).order("id", { ascending: false }).limit(15),
  ]);
  const openRows = unwrap(open) as GameListRow[] | null;
  const liveRows = unwrap(live) as GameListRow[] | null;
  const finishedRows = unwrap(finished) as GameListRow[] | null;
  const summaries = await briefGames([...(openRows ?? []), ...(liveRows ?? []), ...(finishedRows ?? [])]);
  return json({
    open: summaries.slice(0, openRows?.length ?? 0),
    live: summaries.slice(openRows?.length ?? 0, (openRows?.length ?? 0) + (liveRows?.length ?? 0)),
    finished: summaries.slice((openRows?.length ?? 0) + (liveRows?.length ?? 0)),
  });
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
  let inviteeId: number | null = null;
  if (body.inviteeId !== undefined && body.inviteeId !== null) {
    const requestedInvitee = Number(body.inviteeId);
    if (!Number.isSafeInteger(requestedInvitee) || requestedInvitee < 1 || requestedInvitee === me.id) {
      return json({ error: "Convite inválido." }, 400);
    }
    const relation = unwrap(await database().from("friends").select("id").eq("status", "accepted")
      .or(`and(from_id.eq.${me.id},to_id.eq.${requestedInvitee}),and(from_id.eq.${requestedInvitee},to_id.eq.${me.id})`)
      .limit(1).maybeSingle());
    if (!relation) return json({ error: "Você só pode convidar amigos." }, 403);
    inviteeId = requestedInvitee;
  }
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
  const body = await req.json().catch(() => null) as { action?: string; from?: string; to?: string; promo?: string; drop?: string; text?: string; expected_revision?: number } | null;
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
    if (row.status !== "waiting") return json({ error: "A partida já começou ou expirou." }, 409);
    if (isUnjoinedRoomExpired({
      status: row.status, createdAt: row.created_at, whiteId: row.white_id, blackId: row.black_id, tournamentId: row.tournament_id,
    }, Date.now())) {
      await expireUnjoinedGames();
      return json({ error: "A sala expirou após 10 minutos sem adversário." }, 409);
    }
    if (row.creator_id === me.id) return json({ error: "Você criou esta partida; aguarde um adversário." }, 400);
    if (row.invitee_id && row.invitee_id !== me.id) return json({ error: "Convite destinado a outro jogador." }, 403);
    const side = row.white_id ? "black_id" : "white_id";
    const joinCutoff = Date.now() - WAITING_ROOM_TTL_MS;
    const joined = unwrap(await db.from("games").update({
      [side]: me.id, status: "active", last_move_at: Date.now(), rated: row.rated && !me.guest,
      revision: row.revision + 1,
    }).eq("id", row.id).eq("status", "waiting").eq("revision", row.revision)
      .gt("created_at", joinCutoff).is(side, null).select("id").maybeSingle());
    if (!joined) return json({ error: "Outro jogador entrou antes de você." }, 409);
    return json({ ok: true, joined: true });
  }
  if (body.action === "cancel") {
    if (row.status !== "waiting" || row.creator_id !== me.id || (row.white_id !== null && row.black_id !== null)) {
      return json({ error: "Só o criador pode cancelar uma sala ainda sem adversário." }, 403);
    }
    const cancelled = unwrap(await db.from("games").update({
      status: "cancelled", result: "*", reason: "Sala cancelada pelo criador", draw_offer: null,
      revision: row.revision + 1,
    }).eq("id", row.id).eq("status", "waiting").eq("creator_id", me.id).eq("revision", row.revision).select("id").maybeSingle());
    return cancelled ? json({ ok: true }) : json({ error: "A sala mudou; atualize antes de cancelar." }, 409);
  }
  if (!color) return json({ error: "Você não é jogador desta partida." }, 403);
  if (row.status !== "active") return json({ error: "A partida não está ativa." }, 409);
  if (body.action !== "move" && row.time_base > 0) {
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

  if (body.action === "move") {
    if (body.expected_revision !== undefined && !Number.isSafeInteger(body.expected_revision)) {
      return json({ error: "Revisão inválida." }, 400);
    }
    if (body.expected_revision !== undefined && body.expected_revision !== row.revision) {
      return json({ error: "A posição mudou; atualize antes de jogar." }, 409);
    }
    if (!body.to || typeof body.to !== "string" || !/^[a-p]\d{1,2}$/.test(body.to)) return json({ error: "Lance inválido." }, 400);
    const result = await applyServerMove(row, color, { from: body.from, to: body.to, promo: body.promo, drop: body.drop });
    return "error" in result && result.error ? json({ error: result.error }, 400) : json({ ok: true });
  }
  if (body.action === "resign") {
    const result = color === "w" ? "0-1" : "1-0";
    const finished = await finishGame(row, result, "Abandono");
    return finished.status === "finished" && finished.result === result
      ? json({ ok: true })
      : json({ error: "A partida mudou; atualize o estado." }, 409);
  }
  if (body.action === "abort") {
    if (row.tournament_id) return json({ error: "Partidas de torneio não podem ser abortadas; abandone a partida para registrar o resultado." }, 409);
    if (row.moves.length >= 2) return json({ error: "Só é possível abortar antes do 2º lance." }, 400);
    const aborted = unwrap(await db.from("games").update({
      status: "finished", result: "*", reason: "Partida abortada", draw_offer: null, revision: row.revision + 1,
    }).eq("id", row.id).eq("status", "active").eq("revision", row.revision).select("id").maybeSingle());
    return aborted ? json({ ok: true }) : json({ error: "A posição mudou; atualize antes de abortar." }, 409);
  }
  if (body.action === "draw") {
    if (row.draw_offer && row.draw_offer !== color) {
      const finished = await finishGame(row, "1/2-1/2", "Empate por acordo");
      return finished.status === "finished" && finished.result === "1/2-1/2"
        ? json({ ok: true })
        : json({ error: "A partida mudou; atualize o estado." }, 409);
    }
    const offered = unwrap(await db.from("games").update({ draw_offer: color, revision: row.revision + 1 })
      .eq("id", row.id).eq("status", "active").eq("revision", row.revision).select("id").maybeSingle());
    return offered ? json({ ok: true }) : json({ error: "A partida mudou; tente novamente." }, 409);
  }
  if (body.action === "decline") {
    const opponentColor = color === "w" ? "b" : "w";
    if (row.draw_offer !== opponentColor) return json({ error: "Não há oferta de empate do adversário." }, 400);
    const declined = unwrap(await db.from("games").update({ draw_offer: null, revision: row.revision + 1 })
      .eq("id", row.id).eq("status", "active").eq("revision", row.revision).select("id").maybeSingle());
    return declined ? json({ ok: true }) : json({ error: "A partida mudou; tente novamente." }, 409);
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
      .or(`and(from_id.eq.${me.id},to_id.eq.${target.id}),and(from_id.eq.${target.id},to_id.eq.${me.id})`)
      .order("id", { ascending: true }).limit(1).maybeSingle()) as { id: number; from_id: number; to_id: number; status: string } | null;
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
      .or(`and(from_id.eq.${me.id},to_id.eq.${friendId}),and(from_id.eq.${friendId},to_id.eq.${me.id})`)
      .limit(1).maybeSingle());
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
  const tournamentId = unwrap(await database().rpc("create_tournament", {
    p_name: name,
    p_format: format,
    p_variant: variant,
    p_time_base: Math.round(Math.max(1, Math.min(60, Number(body.minutes) || 5)) * 60000),
    p_inc: Math.max(0, Math.min(30, Number(body.inc) || 0)) * 1000,
    p_creator_id: me.id,
    p_created_at: Date.now(),
  })) as number | null;
  if (!tournamentId) throw new Error("Tournament creation did not return an id.");
  return json({ id: tournamentId });
}

function maxRoundsFor(tournament: TournamentRow, count: number) {
  return tournament.format === "swiss" ? Math.max(2, Math.ceil(Math.log2(count))) : Math.ceil(Math.log2(count));
}

async function finishTournamentIfReady(tournamentId: number) {
  const result = unwrap(await database().rpc("finalize_tournament", { p_tid: tournamentId })) as { finished?: boolean } | null;
  return result?.finished === true;
}

async function startRound(tournamentId: number, requestedMaxRounds?: number) {
  const db = database();
  const tournament = unwrap(await db.from("tournaments").select("*").eq("id", tournamentId).maybeSingle()) as TournamentRow | null;
  if (!tournament || (tournament.status !== "open" && tournament.status !== "running")) return false;

  const participants = unwrap(await db.from("tournament_players").select("*").eq("tid", tournamentId)) as {
    id: number; player_id: number; score: number; eliminated: boolean; had_bye: boolean;
  }[] | null;
  const playerRows = unwrap(await db.from("players").select("id,elo")) as { id: number; elo: number }[] | null;
  const elos = new Map((playerRows ?? []).map((player) => [player.id, player.elo]));
  const previousRows = tournament.format === "swiss"
    ? unwrap(await db.from("tournament_matches").select("white_id,black_id").eq("tid", tournamentId)) as { white_id: number; black_id: number | null }[] | null
    : [];
  const pairs = planTournamentRound(
    tournament.format === "swiss" ? "swiss" : "elim",
    (participants ?? []).map((player) => ({
      id: player.id, playerId: player.player_id, score: player.score, eliminated: player.eliminated, hadBye: player.had_bye,
    })),
    (previousRows ?? []).map((match) => ({ whiteId: match.white_id, blackId: match.black_id })),
    elos,
  );
  if (!pairs.length) return false;

  const roundPairs = pairs.map(([first, second]) => {
    if (second === null) return { whiteId: first, blackId: null };
    const [whiteId, blackId] = Math.random() < 0.5 ? [first, second] : [second, first];
    return { whiteId, blackId, code: newCode(), fen: startFenFor(tournament.variant) };
  });
  const maxRounds = tournament.status === "open"
    ? requestedMaxRounds ?? maxRoundsFor(tournament, (participants ?? []).length)
    : null;
  const committed = unwrap(await db.rpc("commit_tournament_round", {
    p_tid: tournamentId,
    p_expected_round: tournament.round,
    p_max_rounds: maxRounds,
    p_pairs: roundPairs,
  })) as boolean | null;
  if (committed) await checkRound(tournamentId);
  return committed === true;
}

async function checkRound(tournamentId: number) {
  if (await finishTournamentIfReady(tournamentId)) return;
  const db = database();
  const tournament = unwrap(await db.from("tournaments").select("*").eq("id", tournamentId).maybeSingle()) as TournamentRow | null;
  if (!tournament || tournament.status !== "running" || tournament.round < 1) return;
  const matches = unwrap(await db.from("tournament_matches").select("result")
    .eq("tid", tournamentId).eq("round", tournament.round)) as { result: string }[] | null;
  if (!matches?.length || matches.some((match) => match.result === "*")) return;
  await startRound(tournamentId);
}

async function onGameFinished(game: GameRow) {
  if (!game.tournament_id || !game.code) return;
  // finish_game commits this match result, score, and prize atomically.
  await checkRound(game.tournament_id);
}

async function tournamentsDelete(req: Request, me: PlayerRow | null) {
  if (!me) return json({ error: "Entre para excluir torneios." }, 401);
  const id = Number(new URL(req.url).searchParams.get("id"));
  if (!Number.isSafeInteger(id) || id < 1) return json({ error: "Torneio inválido." }, 400);
  const deleted = unwrap(await database().rpc("delete_tournament", { p_tid: id, p_creator_id: me.id })) as boolean | null;
  return deleted
    ? json({ ok: true })
    : json({ error: "Só o criador pode excluir um torneio aberto sem partidas ativas." }, 409);
}

async function tournamentDetail(req: Request, id: number, me: PlayerRow | null) {
  if (!Number.isSafeInteger(id) || id < 1) return json({ error: "Torneio inválido." }, 400);
  const db = database();
  const tournament = unwrap(await db.from("tournaments").select("*").eq("id", id).maybeSingle()) as TournamentRow | null;
  if (!tournament) return json({ error: "Torneio não encontrado." }, 404);
  if (req.method === "GET") {
    const [participants, matches] = await Promise.all([
      db.from("tournament_players").select("id,tid,player_id,score,eliminated").eq("tid", id),
      db.from("tournament_matches").select("id,tid,round,white_id,black_id,game_code,result").eq("tid", id),
    ]);
    const participantRows = unwrap(participants) as { id: number; tid: number; player_id: number; score: number; eliminated: boolean }[] | null;
    const matchRows = unwrap(matches) as { id: number; tid: number; round: number; white_id: number; black_id: number | null; game_code: string | null; result: string }[] | null;
    const playerIds = [...new Set([
      ...(participantRows ?? []).map((player) => player.player_id),
      ...(matchRows ?? []).flatMap((match) => [match.white_id, match.black_id]),
      ...(tournament.winner_id ? [tournament.winner_id] : []),
    ].filter((playerId): playerId is number => playerId !== null))];
    const playerRows = playerIds.length
      ? unwrap(await db.from("players").select("id,name,elo").in("id", playerIds)) as { id: number; name: string; elo: number }[] | null
      : [];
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
    const joined = unwrap(await db.rpc("join_tournament", { p_tid: id, p_player_id: me.id })) as boolean | null;
    return joined ? json({ ok: true }) : json({ error: "Inscrições encerradas." }, 409);
  }
  if (body.action === "leave") {
    const left = unwrap(await db.rpc("leave_tournament", { p_tid: id, p_player_id: me.id })) as boolean | null;
    return left ? json({ ok: true }) : json({ error: "Inscrições encerradas." }, 409);
  }
  if (body.action === "start") {
    if (tournament.creator_id !== me.id) return json({ error: "Somente o criador inicia o torneio." }, 403);
    if (tournament.status !== "open") return json({ error: "Torneio já iniciado." }, 409);
    const participants = unwrap(await db.from("tournament_players").select("id").eq("tid", id)) as { id: number }[] | null;
    const count = participants?.length ?? 0;
    if (count < 2) return json({ error: "São necessários ao menos 2 jogadores." }, 400);
    const maxRounds = tournament.format === "swiss" ? Math.max(2, Math.ceil(Math.log2(count))) : Math.ceil(Math.log2(count));
    const started = await startRound(id, maxRounds);
    return started ? json({ ok: true }) : json({ error: "O torneio mudou durante a inicialização. Atualize e tente novamente." }, 409);
  }
  return json({ error: "Ação desconhecida" }, 400);
}

async function tournamentsRoute(req: Request, me: PlayerRow | null) {
  if (req.method === "GET") return tournamentsGet();
  if (req.method === "POST") return createTournament(req, me);
  if (req.method === "DELETE") return tournamentsDelete(req, me);
  return json({ error: "Método não permitido." }, 405);
}

async function notificationsRoute(req: Request, me: PlayerRow | null) {
  if (!me) return json({ error: "Entre para consultar notificações." }, 401);
  const db = database();
  if (req.method === "GET") {
    const rows = unwrap(await db.from("notifications")
      .select("id,kind,title,body,href,created_at,read_at")
      .eq("recipient_id", me.id).order("created_at", { ascending: false }).order("id", { ascending: false }).limit(40)) as {
        id: number; kind: string; title: string; body: string; href: string; created_at: number; read_at: number | null;
      }[] | null;
    const unread = await db.from("notifications").select("id", { count: "exact", head: true })
      .eq("recipient_id", me.id).is("read_at", null);
    if (unread.error) throw unread.error;
    return json({
      notifications: (rows ?? []).map((item) => ({
        id: item.id, kind: item.kind, title: item.title, body: item.body, href: item.href,
        createdAt: item.created_at, readAt: item.read_at,
      })),
      unread: unread.count ?? 0,
    });
  }
  if (req.method !== "POST") return json({ error: "Método não permitido." }, 405);
  const body = await req.json().catch(() => null) as { action?: string; id?: number } | null;
  if (!body) return json({ error: "JSON inválido." }, 400);
  const now = Date.now();
  if (body.action === "read") {
    const id = Number(body.id);
    if (!Number.isSafeInteger(id) || id < 1) return json({ error: "Notificação inválida." }, 400);
    const { error } = await db.from("notifications").update({ read_at: now })
      .eq("id", id).eq("recipient_id", me.id).is("read_at", null);
    if (error) throw error;
    return json({ ok: true });
  }
  if (body.action === "read-all") {
    const { error } = await db.from("notifications").update({ read_at: now })
      .eq("recipient_id", me.id).is("read_at", null);
    if (error) throw error;
    return json({ ok: true });
  }
  return json({ error: "Ação desconhecida." }, 400);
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
  if (path === "/api/notifications") return await notificationsRoute(req, me);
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
    console.error("Ultimate Chess Edge API request failed:", safeErrorMetadata(error));
    return withCors(req, json({ error: "Erro interno do backend Supabase." }, 500), API_METHODS);
  }
}

Deno.serve(handler);
