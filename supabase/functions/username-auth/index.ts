import { createClient } from "npm:@supabase/supabase-js@2";
import { AUTH_METHODS, preflightResponse, withCors } from "../_shared/cors.ts";
import { normalizeRecoveryCode, normalizeUsername, RECOVERY_CODE_COUNT } from "../../../src/lib/auth-input.ts";

const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? Deno.env.get("NEXT_PUBLIC_SUPABASE_URL") ?? "";
const publishableKey = Deno.env.get("SUPABASE_ANON_KEY") ?? Deno.env.get("SUPABASE_PUBLISHABLE_KEY") ?? "";
const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
let admin: ReturnType<typeof createClient> | null = null;
const PASSWORD_MIN = 12;
const PASSWORD_MAX = 128;
const INTERNAL_AUTH_DOMAIN = "accounts.ultimate-chess.invalid";
const MAX_BODY_BYTES = 8192;
const INVALID_CREDENTIALS = "Usuário ou senha inválidos.";
const INVALID_RECOVERY = "Não foi possível recuperar o acesso. Confira o usuário e um código válido.";
const RATE_POLICY = {
  register: { ip: [5, 3600], username: [3, 3600] },
  login: { ip: [30, 900], username: [8, 900] },
  recover: { ip: [6, 900], username: [5, 3600] },
} as const;
let rateLimitPepper: Promise<CryptoKey> | null = null;

type AuthBody = Record<string, unknown>;

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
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

function database() {
  if (!supabaseUrl || !serviceRoleKey) throw new Error("Supabase Auth service configuration is missing.");
  admin ??= createClient(supabaseUrl, serviceRoleKey, { auth: { autoRefreshToken: false, persistSession: false } });
  return admin;
}

function unwrap<T>(result: { data: T | null; error: unknown }): T | null {
  if (result.error) throw result.error;
  return result.data;
}

function hex(bytes: ArrayBuffer | Uint8Array) {
  const value = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  return Array.from(value, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function sha256Hex(value: string) {
  return hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)));
}

function randomHex(bytes = 16) {
  return hex(crypto.getRandomValues(new Uint8Array(bytes)));
}

async function internalAuthEmail(username: string) {
  const projectRef = new URL(supabaseUrl).hostname.split(".")[0];
  const localPart = await sha256Hex(`${projectRef}\u0000${username}`);
  // .invalid is reserved and non-routable. This identity is never returned to clients.
  return `${localPart}@${INTERNAL_AUTH_DOMAIN}`;
}

function constantTimeEqual(left: string, right: string) {
  if (left.length !== right.length) return false;
  let difference = 0;
  for (let index = 0; index < left.length; index++) difference |= left.charCodeAt(index) ^ right.charCodeAt(index);
  return difference === 0;
}

async function waitForMinimumDuration(startedAt: number, minimumMs = 350) {
  const remaining = minimumMs - (Date.now() - startedAt);
  if (remaining > 0) await new Promise((resolve) => setTimeout(resolve, remaining));
}

function requestIp(req: Request) {
  const forwarded = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return (req.headers.get("cf-connecting-ip") || req.headers.get("x-real-ip") || forwarded || "unknown").slice(0, 128);
}

async function hashedRateKey(value: string) {
  if (!serviceRoleKey) throw new Error("Rate-limit secret is unavailable.");
  rateLimitPepper ??= crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(serviceRoleKey),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const key = await rateLimitPepper;
  return hex(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(value)));
}

async function consumeLimit(key: string, maximum: number, windowSeconds: number) {
  const { data, error } = await database().rpc("consume_auth_rate_limit", {
    p_key_hash: await hashedRateKey(key),
    p_max_attempts: maximum,
    p_window_seconds: windowSeconds,
  });
  if (error) throw error;
  return data === true;
}

async function allowAttempt(req: Request, action: keyof typeof RATE_POLICY, username?: string) {
  const policy = RATE_POLICY[action];
  if (!await consumeLimit(`${action}:ip:${requestIp(req)}`, policy.ip[0], policy.ip[1])) return false;
  if (username && !await consumeLimit(`${action}:username:${username}`, policy.username[0], policy.username[1])) return false;
  return true;
}

function passwordIsValid(value: unknown): value is string {
  return typeof value === "string" && value.length >= PASSWORD_MIN && value.length <= PASSWORD_MAX;
}

function authClient() {
  if (!supabaseUrl || !publishableKey) throw new Error("Supabase Auth client configuration is missing.");
  return createClient(supabaseUrl, publishableKey, {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
  });
}

function registrationAccepted(startedAt: number) {
  return waitForMinimumDuration(startedAt, 1000).then(() => json({ ok: true }, 202));
}

async function register(req: Request, body: AuthBody) {
  const startedAt = Date.now();
  const username = normalizeUsername(body.username);
  if (!await allowAttempt(req, "register", username ?? undefined)) {
    return json({ error: "Muitas tentativas. Aguarde antes de tentar novamente." }, 429);
  }

  const recoveryCodes = Array.isArray(body.recoveryCodes) ? body.recoveryCodes.map(normalizeRecoveryCode) : [];
  if (!username || !passwordIsValid(body.password) || recoveryCodes.length !== RECOVERY_CODE_COUNT
      || recoveryCodes.some((code) => !code) || new Set(recoveryCodes).size !== RECOVERY_CODE_COUNT) {
    return json({ error: `Use um username válido, uma senha de ${PASSWORD_MIN}–${PASSWORD_MAX} caracteres e ${RECOVERY_CODE_COUNT} códigos de recuperação.` }, 400);
  }

  // Escape LIKE wildcards because underscore is allowed inside a username.
  const exactLikePattern = username.replace(/[\\%_]/g, "\\$&");
  const existingPlayer = unwrap(await database().from("players").select("id")
    .ilike("name", exactLikePattern).limit(1).maybeSingle());
  if (existingPlayer) return registrationAccepted(startedAt);

  const email = await internalAuthEmail(username);
  const { data, error } = await database().auth.admin.createUser({
    email,
    password: body.password,
    email_confirm: true,
    user_metadata: { name: username, guest: false },
  });
  if (error) {
    if (["email_exists", "user_already_exists"].includes(error.code ?? "")) return registrationAccepted(startedAt);
    if (error.status === 429) return json({ error: "Muitas tentativas. Aguarde antes de tentar novamente." }, 429);
    console.error("Username signup failed at Supabase Auth", { status: error.status, code: error.code });
    return json({ error: "Cadastro temporariamente indisponível. Tente novamente mais tarde." }, 503);
  }

  const player = unwrap(await database().from("players").select("id").eq("auth_user_id", data.user.id).maybeSingle());
  if (!player) {
    await database().auth.admin.deleteUser(data.user.id);
    return json({ error: "Não foi possível concluir o cadastro. Tente novamente mais tarde." }, 503);
  }

  const records = await Promise.all((recoveryCodes as string[]).map(async (code) => {
    const salt = randomHex();
    return { auth_user_id: data.user.id, code_hash: await sha256Hex(`${salt}:${code}`), code_salt: salt, created_at: Date.now() };
  }));
  const { error: recoveryError } = await database().from("auth_recovery_codes").insert(records);
  if (recoveryError) {
    await database().auth.admin.deleteUser(data.user.id);
    console.error("Could not initialize recovery credentials", { code: recoveryError.code });
    return json({ error: "Não foi possível concluir o cadastro. Tente novamente mais tarde." }, 503);
  }
  return registrationAccepted(startedAt);
}

async function login(req: Request, body: AuthBody) {
  const startedAt = Date.now();
  const username = normalizeUsername(body.username);
  if (!await allowAttempt(req, "login", username ?? undefined)) {
    return json({ error: "Muitas tentativas. Aguarde antes de tentar novamente." }, 429);
  }
  if (!username || typeof body.password !== "string" || body.password.length > PASSWORD_MAX) {
    await waitForMinimumDuration(startedAt);
    return json({ error: INVALID_CREDENTIALS }, 401);
  }

  const email = await internalAuthEmail(username);
  const { data, error } = await authClient().auth.signInWithPassword({ email, password: body.password });
  if (error || !data.session || !data.user) {
    await waitForMinimumDuration(startedAt);
    return json({ error: INVALID_CREDENTIALS }, 401);
  }

  const player = unwrap(await database().from("players").select("id,name,elo,wins,losses,draws,xp,guest")
    .eq("auth_user_id", data.user.id).maybeSingle());
  if (!player || player.guest) {
    await database().auth.admin.signOut(data.session.access_token, "global");
    await waitForMinimumDuration(startedAt);
    return json({ error: INVALID_CREDENTIALS }, 401);
  }

  await waitForMinimumDuration(startedAt);
  return json({
    me: player,
    session: {
      access_token: data.session.access_token,
      refresh_token: data.session.refresh_token,
      expires_in: data.session.expires_in,
      expires_at: data.session.expires_at,
      token_type: data.session.token_type,
    },
  });
}

async function recover(req: Request, body: AuthBody) {
  const startedAt = Date.now();
  const username = normalizeUsername(body.username);
  if (!await allowAttempt(req, "recover", username ?? undefined)) {
    return json({ error: "Muitas tentativas. Aguarde antes de tentar novamente." }, 429);
  }
  const recoveryCode = normalizeRecoveryCode(body.recoveryCode);
  if (!username || !recoveryCode || !passwordIsValid(body.newPassword)) {
    await waitForMinimumDuration(startedAt);
    return json({ error: INVALID_RECOVERY }, 401);
  }

  const player = unwrap(await database().from("players").select("auth_user_id,guest").eq("name", username).maybeSingle()) as { auth_user_id: string; guest: boolean } | null;
  if (!player || player.guest) {
    await waitForMinimumDuration(startedAt);
    return json({ error: INVALID_RECOVERY }, 401);
  }
  const rows = unwrap(await database().from("auth_recovery_codes").select("code_hash,code_salt")
    .eq("auth_user_id", player.auth_user_id).is("consumed_at", null)) as { code_hash: string; code_salt: string }[] | null;
  let matched: { code_hash: string; code_salt: string } | null = null;
  for (const row of rows ?? []) {
    const candidate = await sha256Hex(`${row.code_salt}:${recoveryCode}`);
    if (constantTimeEqual(candidate, row.code_hash)) matched = row;
  }
  if (!matched) {
    await waitForMinimumDuration(startedAt);
    return json({ error: INVALID_RECOVERY }, 401);
  }

  const consumed = unwrap(await database().from("auth_recovery_codes").update({ consumed_at: Date.now() })
    .eq("auth_user_id", player.auth_user_id).eq("code_hash", matched.code_hash)
    .eq("code_salt", matched.code_salt).is("consumed_at", null)
    .select("auth_user_id").maybeSingle());
  if (!consumed) {
    await waitForMinimumDuration(startedAt);
    return json({ error: INVALID_RECOVERY }, 401);
  }

  const passwordChange = await database().auth.admin.updateUserById(player.auth_user_id, { password: body.newPassword });
  if (passwordChange.error) {
    console.error("Password recovery failed after consuming one recovery code", { code: passwordChange.error.code });
    return json({ error: "Não foi possível concluir a recuperação. Se necessário, tente outro código da sua lista." }, 503);
  }

  let sessionsRevoked = false;
  const email = await internalAuthEmail(username);
  const freshSession = await authClient().auth.signInWithPassword({ email, password: body.newPassword });
  if (!freshSession.error && freshSession.data.session) {
    const revoked = await database().auth.admin.signOut(freshSession.data.session.access_token, "global");
    sessionsRevoked = !revoked.error;
  }

  await waitForMinimumDuration(startedAt);
  return json({ ok: true, sessionsRevoked });
}

async function readBody(req: Request): Promise<{ body?: AuthBody; tooLarge?: true }> {
  const declaredLength = Number(req.headers.get("content-length") ?? 0);
  if (declaredLength > MAX_BODY_BYTES) return { tooLarge: true };
  if (!req.body) return {};

  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    totalBytes += value.byteLength;
    if (totalBytes > MAX_BODY_BYTES) {
      await reader.cancel();
      return { tooLarge: true };
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  const value: unknown = JSON.parse(new TextDecoder().decode(bytes));
  return value && typeof value === "object" && !Array.isArray(value) ? { body: value as AuthBody } : {};
}

async function currentPlayer(req: Request) {
  const token = req.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token || !supabaseUrl || !publishableKey) return null;
  const { data, error } = await authClient().auth.getUser(token);
  if (error || !data.user) return null;
  const player = unwrap(await database().from("players")
    .select("id,name,elo,wins,losses,draws,xp,guest").eq("auth_user_id", data.user.id).maybeSingle()) as {
      id: number; name: string; elo: number; wins: number; losses: number; draws: number; xp: number; guest: boolean;
    } | null;
  if (!player || player.guest) return null;
  const { error: updateError } = await database().from("players").update({ last_seen: Date.now() }).eq("id", player.id);
  if (updateError) throw updateError;
  return player;
}

async function route(req: Request) {
  if (!supabaseUrl || !serviceRoleKey) return json({ error: "O backend Supabase ainda não está pronto." }, 503);
  if (req.method === "GET") {
    const me = await currentPlayer(req);
    return json({ me });
  }
  if (req.method !== "POST") return json({ error: "Método não permitido." }, 405);

  let parsed: Awaited<ReturnType<typeof readBody>>;
  try {
    parsed = await readBody(req);
  } catch {
    return json({ error: "Solicitação inválida." }, 400);
  }
  if (parsed.tooLarge) return json({ error: "Solicitação muito grande." }, 413);
  const body = parsed.body;
  if (!body) return json({ error: "Solicitação inválida." }, 400);
  if (body.action === "register") return await register(req, body);
  if (body.action === "login") return await login(req, body);
  if (body.action === "recover") return await recover(req, body);
  return json({ error: "Ação de autenticação desconhecida." }, 400);
}

async function handler(req: Request) {
  // Preflight must not depend on auth state or backend credentials.
  if (req.method === "OPTIONS") return preflightResponse(req, AUTH_METHODS);
  try {
    return withCors(req, await route(req), AUTH_METHODS);
  } catch (error) {
    console.error("Username auth request failed:", safeErrorMetadata(error));
    return withCors(req, json({ error: "Erro interno de autenticação." }, 500), AUTH_METHODS);
  }
}

Deno.serve(handler);
