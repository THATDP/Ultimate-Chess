import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

const deploymentSource = readFileSync(new URL("../src/lib/deployment.ts", import.meta.url), "utf8");
function publicConstant(name) {
  const match = deploymentSource.match(new RegExp(`const\\s+${name}\\s*=\\s*[\"']([^\"']+)[\"']`));
  return match?.[1] ?? "";
}

const supabaseUrl = (process.env.NEXT_PUBLIC_SUPABASE_URL || publicConstant("PAGES_SUPABASE_URL")).replace(/\/$/, "");
const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || publicConstant("PAGES_SUPABASE_PUBLISHABLE_KEY");
const origin = "https://thatdp.github.io";
if (process.env.ALLOW_PRODUCTION_E2E !== "true") {
  console.error("Refusing to create disposable users or games in production. Set ALLOW_PRODUCTION_E2E=true only for an explicitly approved production test.");
  process.exit(2);
}
if (!supabaseUrl || !publishableKey) {
  console.error("Online games E2E needs the public Supabase URL and publishable key; it never uses a secret key.");
  process.exit(2);
}

const testPrefix = `ucg${randomBytes(8).toString("hex")}`;
const usernames = { a: `${testPrefix}a`, b: `${testPrefix}b` };
const passwords = { a: randomBytes(24).toString("base64url"), b: randomBytes(24).toString("base64url") };
const sessions = {};
const profiles = {};
const persistedSessionStores = { a: new Map(), b: new Map() };
const realtimeClients = new Set();
const subscriptions = new Set();
const gameCodes = new Set();
let activeGameCode = null;
let failedPhase = "setup";

// The unique prefix is intentionally the only cleanup identifier printed; no password, recovery code, JWT or room code is logged.
console.log(`::notice title=ONLINE_GAMES_E2E_CLEANUP::${testPrefix}`);

function recoveryCodes() {
  return Array.from({ length: 10 }, () => randomBytes(24).toString("hex").toUpperCase());
}

async function callFunction(slug, path, { method = "GET", body, token } = {}) {
  const headers = { Origin: origin, apikey: publishableKey };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (token) headers.Authorization = `Bearer ${token}`;
  const url = `${supabaseUrl}/functions/v1/${slug}${path}`;
  const response = await fetch(url, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: "no-store",
    signal: AbortSignal.timeout(20_000),
  });
  const text = await response.text();
  let payload = null;
  try { payload = text ? JSON.parse(text) : null; } catch { /* Keep only status in diagnostics. */ }
  return { response, payload };
}

function assertResponse(result, status, label) {
  assert.equal(result.response.status, status, `${label}: expected HTTP ${status}, got ${result.response.status}`);
  assert.ok(result.payload && typeof result.payload === "object" && !Array.isArray(result.payload), `${label}: expected JSON object`);
  if (typeof result.payload?.error === "string") assert.fail(`${label}: ${result.payload.error}`);
  return result.payload;
}

async function authPost(body) {
  return callFunction("username-auth", "/api/auth", { method: "POST", body });
}

async function apiGet(path, actor) {
  const result = await callFunction("ultimate-chess-api", path, { token: actor?.access_token });
  return assertResponse(result, 200, `GET ${path}`);
}

async function apiPost(path, body, actor) {
  const result = await callFunction("ultimate-chess-api", path, { method: "POST", body, token: actor?.access_token });
  return { ...result, data: assertResponse(result, 200, `POST ${path}`) };
}

async function loginAs(side) {
  const result = await authPost({ action: "login", username: usernames[side], password: passwords[side] });
  const body = assertResponse(result, 200, `login user ${side.toUpperCase()}`);
  assert.ok(body.session?.access_token && body.session?.refresh_token, `user ${side.toUpperCase()} received a Supabase session`);
  assert.equal(body.me?.name, usernames[side], `user ${side.toUpperCase()} profile`);
  sessions[side] = body.session;
  profiles[side] = body.me;
  return body;
}

function persistentBrowserClient(side) {
  const store = persistedSessionStores[side];
  const storage = {
    getItem: async (key) => store.get(key) ?? null,
    setItem: async (key, value) => { store.set(key, value); },
    removeItem: async (key) => { store.delete(key); },
  };
  return createClient(supabaseUrl, publishableKey, {
    auth: { autoRefreshToken: false, persistSession: true, detectSessionInUrl: false, storage },
  });
}

async function reloadSession(side) {
  const beforeReload = persistentBrowserClient(side);
  const { error: setError } = await beforeReload.auth.setSession(sessions[side]);
  assert.equal(setError, null, `user ${side.toUpperCase()} persisted a Supabase browser session`);

  // Construct a fresh client over the same persistent storage, as a full page reload would.
  const afterReload = persistentBrowserClient(side);
  const { data: restored, error: restoreError } = await afterReload.auth.getSession();
  assert.equal(restoreError, null, `user ${side.toUpperCase()} restored a Supabase session after reload`);
  assert.ok(restored.session?.access_token, `user ${side.toUpperCase()} retained an access token after reload`);
  assert.ok(restored.session?.refresh_token, `user ${side.toUpperCase()} retained a refresh token after reload`);
  const { data: identity, error: identityError } = await afterReload.auth.getUser();
  assert.equal(identityError, null, `user ${side.toUpperCase()} session remains valid after reload`);
  assert.ok(identity.user?.id, `user ${side.toUpperCase()} identity is restored after reload`);

  const profile = assertResponse(await callFunction("username-auth", "/api/auth", {
    token: restored.session.access_token,
  }), 200, `profile restored after reload for user ${side.toUpperCase()}`);
  assert.equal(profile.me?.id, profiles[side].id, `user ${side.toUpperCase()} profile matches after reload`);
  sessions[side] = restored.session;
}

async function registerUsers() {
  for (const side of ["a", "b"]) {
    const result = await authPost({
      action: "register",
      username: usernames[side],
      password: passwords[side],
      recoveryCodes: recoveryCodes(),
    });
    const body = assertResponse(result, 202, `register user ${side.toUpperCase()}`);
    assert.equal(body.ok, true, `user ${side.toUpperCase()} accepted for registration`);
  }
  await Promise.all([loginAs("a"), loginAs("b")]);
}

async function waitUntil(label, action, predicate, timeoutMs = 12_000) {
  const stopAt = Date.now() + timeoutMs;
  let last;
  while (Date.now() < stopAt) {
    last = await action();
    if (predicate(last)) return last;
    await new Promise((resolve) => setTimeout(resolve, 350));
  }
  assert.fail(`${label}: expected state did not appear within ${timeoutMs} ms`);
}

async function room(actor, code) {
  return apiGet(`/api/games/${encodeURIComponent(code)}?v=online-e2e`, actor);
}

function movesFromRealtimeRow(row) {
  if (Array.isArray(row?.moves)) return row.moves;
  if (typeof row?.moves === "string") {
    try {
      const parsed = JSON.parse(row.moves);
      return Array.isArray(parsed) ? parsed : null;
    } catch { /* Report the payload shape in the timeout diagnostic below. */ }
  }
  return null;
}

async function newRealtimeWatcher(side, code, suffix) {
  const client = createClient(supabaseUrl, publishableKey, {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
  });
  realtimeClients.add(client);
  const { error: sessionError } = await client.auth.setSession({
    access_token: sessions[side].access_token,
    refresh_token: sessions[side].refresh_token,
  });
  if (sessionError) throw new Error(`Realtime auth setup for ${side.toUpperCase()} failed: ${sessionError.message}`);
  await client.realtime.setAuth(sessions[side].access_token);

  const events = [];
  const waiters = new Set();
  const channel = client.channel(`online-games-e2e-${testPrefix}-${side}-${suffix}`)
    .on("postgres_changes", {
      event: "*",
      schema: "public",
      table: "games",
    }, (payload) => {
      if (payload.new?.code !== code) return;
      events.push(payload.new);
      const moves = movesFromRealtimeRow(payload.new);
      for (const waiter of [...waiters]) {
        if (moves && moves.length >= waiter.ply) {
          clearTimeout(waiter.timer);
          waiters.delete(waiter);
          waiter.resolve(payload.new);
        }
      }
    });
  const subscription = { client, channel, waiters };
  subscriptions.add(subscription);

  const ready = new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Realtime subscription for ${side.toUpperCase()} timed out`)), 15_000);
    channel.subscribe((status, error) => {
      if (status === "SUBSCRIBED") {
        clearTimeout(timer);
        resolve();
      } else if (["CHANNEL_ERROR", "TIMED_OUT", "CLOSED"].includes(status)) {
        clearTimeout(timer);
        reject(new Error(`Realtime subscription for ${side.toUpperCase()} failed (${status}${error?.message ? `: ${error.message}` : ""})`));
      }
    });
  });
  await ready;

  return {
    waitForPly(ply, timeoutMs = 12_000) {
      const existing = events.find((event) => (movesFromRealtimeRow(event)?.length ?? 0) >= ply);
      if (existing) return Promise.resolve(existing);
      return new Promise((resolve, reject) => {
        const waiter = { ply, resolve, reject, timer: null };
        waiter.timer = setTimeout(() => {
          waiters.delete(waiter);
          const last = events.at(-1);
          const keys = last ? Object.keys(last).join(",") : "none";
          const movesType = last ? typeof last.moves : "unavailable";
          const movesCount = movesFromRealtimeRow(last)?.length ?? "unavailable";
          reject(new Error(`Realtime ${side.toUpperCase()} did not receive ply ${ply} (matchingEvents=${events.length}, lastRowKeys=${keys}, movesType=${movesType}, movesCount=${movesCount})`));
        }, timeoutMs);
        waiters.add(waiter);
      });
    },
    async close() {
      for (const waiter of waiters) {
        clearTimeout(waiter.timer);
        waiter.reject(new Error("Realtime watcher closed"));
      }
      waiters.clear();
      subscriptions.delete(subscription);
      await client.removeChannel(channel);
    },
  };
}

async function closeAllRealtime() {
  for (const subscription of [...subscriptions]) {
    for (const waiter of subscription.waiters) {
      clearTimeout(waiter.timer);
      waiter.reject(new Error("E2E cleanup"));
    }
    await subscription.client.removeChannel(subscription.channel).catch(() => undefined);
    subscriptions.delete(subscription);
  }
  for (const client of realtimeClients) await client.auth.signOut({ scope: "local" }).catch(() => undefined);
  realtimeClients.clear();
}

async function playAndVerify({ actor, recipient, receiverWatcher, code, move, ply }) {
  const result = await apiPost(`/api/games/${code}`, { action: "move", ...move }, actor);
  assert.equal(result.data.ok, true, `ply ${ply} accepted by the server`);
  const event = await receiverWatcher.waitForPly(ply);
  assert.equal(event.code, code, `Realtime event for ply ${ply} is for the same room`);
  const [senderView, recipientView] = await Promise.all([room(actor, code), room(recipient, code)]);
  assert.equal(senderView.moves.length, ply, `sender sees ply ${ply}`);
  assert.equal(recipientView.moves.length, ply, `recipient sees ply ${ply}`);
  assert.equal(senderView.fen, recipientView.fen, `both users see the same FEN at ply ${ply}`);
  assert.equal(senderView.fen, event.fen, `Realtime event carries the persisted FEN at ply ${ply}`);
  assert.deepEqual(senderView.moves, recipientView.moves, `both users see the same history at ply ${ply}`);
  return { senderView, recipientView };
}

async function createFriendChallengeWithAWhite() {
  for (let attempt = 0; attempt < 10; attempt++) {
    const { data } = await apiPost("/api/social", {
      action: "challenge",
      friendId: profiles.b.id,
      variant: "standard",
      minutes: 0,
      inc: 0,
    }, sessions.a);
    assert.ok(typeof data.code === "string" && /^[A-F0-9]{32}$/.test(data.code), "friend challenge generated a 128-bit room code");
    gameCodes.add(data.code);
    activeGameCode = data.code;
    const view = await room(sessions.a, data.code);
    if (view.me === "w") return data.code;

    // The UI randomly assigns colors; delete only this test-created waiting room before retrying.
    const cancel = await apiPost(`/api/games/${data.code}`, { action: "cancel" }, sessions.a);
    assert.equal(cancel.data.ok, true, "test challenge with the wrong initial color was cancelled");
    activeGameCode = null;
  }
  assert.fail("Could not obtain a test invite where user A is White after 10 random color assignments");
}

async function cleanupGame() {
  if (!activeGameCode || !sessions.a) return;
  try {
    const current = await room(sessions.a, activeGameCode);
    if (current.status === "waiting") {
      await callFunction("ultimate-chess-api", `/api/games/${activeGameCode}`, {
        method: "POST", body: { action: "cancel" }, token: sessions.a.access_token,
      });
    } else if (current.status === "active") {
      await callFunction("ultimate-chess-api", `/api/games/${activeGameCode}`, {
        method: "POST", body: { action: "resign" }, token: sessions.a.access_token,
      });
    }
  } catch { /* The CI emits the unique test prefix so remaining DB rows can be cleaned explicitly. */ }
}

async function main() {
  try {
    failedPhase = "create two real Supabase Auth accounts";
    await registerUsers();
    assert.notEqual(profiles.a.id, profiles.b.id, "A and B are distinct Supabase users");

    failedPhase = "create and accept the friendship";
    const add = await apiPost("/api/social", { action: "add", name: usernames.b }, sessions.a);
    assert.equal(add.data.ok, true, "A sent B a friend request");
    const pending = await waitUntil("friend request", () => apiGet("/api/social", sessions.b),
      (data) => Array.isArray(data.incoming) && data.incoming.some((item) => item.player?.id === profiles.a.id));
    const relation = pending.incoming.find((item) => item.player?.id === profiles.a.id);
    assert.ok(Number.isInteger(relation?.relId), "B received A's friend request ID");
    const accepted = await apiPost("/api/social", { action: "accept", relId: relation.relId }, sessions.b);
    assert.equal(accepted.data.ok, true, "B accepted the friend request");
    await waitUntil("accepted friendship visible to A", () => apiGet("/api/social", sessions.a),
      (data) => Array.isArray(data.friends) && data.friends.some((item) => item.player?.id === profiles.b.id && item.status === "friend"));

    failedPhase = "create friend invite and deliver it to B";
    const code = await createFriendChallengeWithAWhite();
    const inviteState = await waitUntil("friend game invite", () => apiGet("/api/social", sessions.b),
      (data) => Array.isArray(data.invites) && data.invites.some((invite) => invite.code === code));
    assert.equal(inviteState.invites.find((invite) => invite.code === code)?.from, usernames.a, "B sees the invite from A");
    const waitingA = await room(sessions.a, code);
    const waitingB = await room(sessions.b, code);
    assert.equal(waitingA.code, waitingB.code, "both users opened the same waiting game");
    assert.equal(waitingA.status, "waiting");
    assert.equal(waitingB.status, "waiting");
    assert.equal(waitingA.me, "w", "A owns the White seat before B joins");
    assert.equal(waitingB.me, null, "B is not a player until accepting the room");
    assert.equal(waitingA.inviteeId, profiles.b.id, "invite is addressed to B");

    failedPhase = "B accepts and both join the same persisted room";
    const join = await apiPost(`/api/games/${code}`, { action: "join" }, sessions.b);
    assert.equal(join.data.joined, true, "B joined the waiting room");
    const [activeA, activeB] = await Promise.all([room(sessions.a, code), room(sessions.b, code)]);
    assert.equal(activeA.status, "active");
    assert.equal(activeB.status, "active");
    assert.equal(activeA.code, activeB.code, "A and B share one room code");
    assert.equal(activeA.me, "w");
    assert.equal(activeB.me, "b");
    assert.equal(activeA.white.id, profiles.a.id);
    assert.equal(activeA.black.id, profiles.b.id);
    assert.deepEqual(activeA.moves, activeB.moves);

    failedPhase = "verify turn enforcement and reject a legal-shaped out-of-turn request";
    const firstWatcherB = await newRealtimeWatcher("b", code, "before-first-move");
    const first = await playAndVerify({
      actor: sessions.a,
      recipient: sessions.b,
      receiverWatcher: firstWatcherB,
      code,
      move: { from: "e2", to: "e4" },
      ply: 1,
    });
    assert.equal(first.senderView.fen.split(/\s+/)[1], "b", "turn changes to Black after A's move");
    const outOfTurn = await callFunction("ultimate-chess-api", `/api/games/${code}`, {
      method: "POST", body: { action: "move", from: "e7", to: "e5" }, token: sessions.a.access_token,
    });
    assert.equal(outOfTurn.response.status, 400, "A's second move is rejected while B owns the turn");
    assert.match(outOfTurn.payload?.error ?? "", /N[aã]o [eé] a sua vez/i, "server reports a turn violation instead of accepting it");
    const afterRejectedTurn = await room(sessions.b, code);
    assert.equal(afterRejectedTurn.moves.length, 1, "rejected move did not alter the persisted game");

    failedPhase = "B replies and A receives the persisted move over Realtime";
    const firstWatcherA = await newRealtimeWatcher("a", code, "before-second-move");
    const second = await playAndVerify({
      actor: sessions.b,
      recipient: sessions.a,
      receiverWatcher: firstWatcherA,
      code,
      move: { from: "e7", to: "e5" },
      ply: 2,
    });
    assert.equal(second.senderView.fen.split(/\s+/)[1], "w", "turn changes back to White after B's move");
    await firstWatcherA.close();
    await firstWatcherB.close();

    failedPhase = "reload both Supabase clients and recover the persisted game";
    await Promise.all([reloadSession("a"), reloadSession("b")]);
    const [reloadedA, reloadedB] = await Promise.all([room(sessions.a, code), room(sessions.b, code)]);
    assert.equal(reloadedA.status, "active");
    assert.equal(reloadedA.fen, reloadedB.fen, "reload restores the same board for both users");
    assert.deepEqual(reloadedA.moves, reloadedB.moves, "reload restores the same move history");
    assert.equal(reloadedA.moves.length, 2);

    failedPhase = "reconnect Realtime, continue the game, and resync after a player disconnects";
    const reconnectWatcherB = await newRealtimeWatcher("b", code, "after-reload");
    const reconnectWatcherA = await newRealtimeWatcher("a", code, "after-reload");
    const third = await playAndVerify({
      actor: sessions.a,
      recipient: sessions.b,
      receiverWatcher: reconnectWatcherB,
      code,
      move: { from: "g1", to: "f3" },
      ply: 3,
    });
    assert.equal(third.senderView.fen.split(/\s+/)[1], "b");
    await reconnectWatcherB.close(); // B deliberately drops the Realtime channel.
    await new Promise((resolve) => setTimeout(resolve, 500));
    const fourth = await playAndVerify({
      actor: sessions.b,
      recipient: sessions.a,
      receiverWatcher: reconnectWatcherA,
      code,
      move: { from: "b8", to: "c6" },
      ply: 4,
    });
    assert.equal(fourth.senderView.fen.split(/\s+/)[1], "w");
    const returnedB = await newRealtimeWatcher("b", code, "after-disconnect");
    const [returnViewA, returnViewB] = await Promise.all([room(sessions.a, code), room(sessions.b, code)]);
    assert.equal(returnViewA.fen, returnViewB.fen, "reconnected B loads the current board");
    assert.equal(returnViewB.moves.length, 4, "reconnected B restores the complete history");
    const fifth = await playAndVerify({
      actor: sessions.a,
      recipient: sessions.b,
      receiverWatcher: returnedB,
      code,
      move: { from: "f1", to: "c4" },
      ply: 5,
    });
    assert.equal(fifth.senderView.fen.split(/\s+/)[1], "b");
    const sixth = await playAndVerify({
      actor: sessions.b,
      recipient: sessions.a,
      receiverWatcher: reconnectWatcherA,
      code,
      move: { from: "g8", to: "f6" },
      ply: 6,
    });
    assert.equal(sixth.senderView.status, "active");
    await reconnectWatcherA.close();
    await returnedB.close();

    failedPhase = "complete the real two-account online game flow";
    const summary = "Two Supabase users; friend request/accept; invite delivery; same room join; rejected out-of-turn move; six legal moves; Realtime delivery both ways; persisted sessions and game state after client reload; disconnect/reconnect recovery.";
    console.log(`ONLINE GAMES E2E PASSED: ${summary}`);
    console.log(`::notice title=ONLINE_GAMES_E2E_PASSED::${summary}`);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unexpected failure";
    const safeMessage = message.replace(/[\r\n]/g, " ").slice(0, 600);
    console.error(`ONLINE GAMES E2E FAILED at ${failedPhase}: ${safeMessage}`);
    console.log(`::error title=Online games E2E (${failedPhase})::${safeMessage}`);
    process.exitCode = 1;
  } finally {
    await cleanupGame();
    await closeAllRealtime();
    // Include the unique prefix even if a failure happened before creating the game;
    // remove matching rows/users with a targeted Supabase SQL cleanup after the CI run.
    console.log(`::notice title=ONLINE_GAMES_E2E_CLEANUP::prefix=${testPrefix};users=${usernames.a},${usernames.b};room_count=${gameCodes.size}`);
  }
}

await main();
