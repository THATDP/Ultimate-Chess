import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { chromium } from "playwright";

const deploymentSource = readFileSync(new URL("../src/lib/deployment.ts", import.meta.url), "utf8");
function publicConstant(name) {
  const match = deploymentSource.match(new RegExp(`const\\s+${name}\\s*=\\s*[\"']([^\"']+)[\"']`));
  return match?.[1] ?? "";
}

const supabaseUrl = (process.env.NEXT_PUBLIC_SUPABASE_URL || publicConstant("PAGES_SUPABASE_URL")).replace(/\/$/, "");
const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || publicConstant("PAGES_SUPABASE_PUBLISHABLE_KEY");
const origin = "https://thatdp.github.io";
const siteBaseUrl = (process.env.ONLINE_E2E_SITE_URL || `${origin}/Ultimate-Chess`).replace(/\/+$/, "");
const sitePathPrefix = new URL(siteBaseUrl).pathname.replace(/\/+$/, "");
function isRoomPage(url) {
  return url.origin === new URL(siteBaseUrl).origin
    && url.pathname === `${sitePathPrefix}/multiplayer/room/`
    && url.searchParams.has("code");
}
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
const subscriptions = new Set();
const eventReceivedAt = new WeakMap();
const moveLatencySamples = [];
const gameCodes = new Set();
const tournamentIds = new Set();
const WAITING_ROOM_TTL_MS = 10 * 60 * 1000;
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

async function apiNotifications(actor) {
  const data = await apiGet("/api/notifications", actor);
  assert.ok(Array.isArray(data.notifications), "authenticated notification route returns an array");
  assert.ok(Number.isSafeInteger(data.unread) && data.unread >= 0, "authenticated notification route returns an unread count");
  return data;
}

async function waitForNotification(actor, label, predicate) {
  const state = await waitUntil(label, () => apiNotifications(actor),
    (data) => data.notifications.some(predicate));
  return state.notifications.find(predicate);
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

function roomUrl(code) {
  return `${siteBaseUrl}/multiplayer/room/?code=${encodeURIComponent(code)}`;
}

async function loginInBrowser(page, side) {
  const authResponses = [];
  const requestFailures = [];
  page.on("response", (response) => {
    if (response.url().includes("/functions/v1/username-auth/api/auth")) {
      authResponses.push({ method: response.request().method(), status: response.status() });
    }
  });
  page.on("requestfailed", (request) => {
    if (request.url().includes("/functions/v1/username-auth/api/auth")) {
      requestFailures.push(request.failure()?.errorText ?? "unknown network failure");
    }
  });
  await page.goto(`${siteBaseUrl}/community/`, { waitUntil: "domcontentloaded" });
  await page.getByLabel("Username").fill(usernames[side]);
  await page.getByLabel("Senha").fill(passwords[side]);
  await page.locator("form").getByRole("button", { name: "Entrar", exact: true }).click();
  try {
    await page.locator("#auth-username").waitFor({ state: "detached", timeout: 20_000 });
  } catch {
    const alerts = await page.getByRole("alert").allTextContents();
    const status = await page.getByRole("status").allTextContents();
    throw new Error(`Browser login for ${side.toUpperCase()} did not complete (authResponses=${JSON.stringify(authResponses)}, requestFailures=${JSON.stringify(requestFailures)}, alerts=${JSON.stringify(alerts)}, status=${JSON.stringify(status)})`);
  }
  await page.locator(".tab").filter({ hasText: "Amigos" }).click();
  await page.getByPlaceholder("Nome exato do jogador").waitFor({ state: "visible", timeout: 20_000 });
}

async function waitForBoard(page) {
  await page.waitForFunction(() => document.querySelectorAll("[data-sq]").length === 64, null, { timeout: 20_000 });
}

async function browserBoard(page) {
  return page.locator("[data-sq]").evaluateAll((cells) => cells.map((cell) => {
    const piece = cell.querySelector("[role='img'], img[alt]");
    const label = piece?.getAttribute("aria-label") ?? piece?.getAttribute("alt") ?? "";
    return [cell.getAttribute("data-sq"), label];
  }).sort(([left], [right]) => left.localeCompare(right)));
}

async function assertNoVisibleUiErrors(page, label) {
  const alerts = page.getByRole("alert");
  const messages = [];
  for (let index = 0; index < await alerts.count(); index++) {
    const alert = alerts.nth(index);
    if (!await alert.isVisible()) continue;
    const message = (await alert.innerText()).trim();
    if (message) messages.push(message);
  }
  assert.deepEqual(messages, [], `${label} has no visible server or UI alerts`);
}

async function assertBrowserRoomRead(browserSession, side) {
  await waitUntil(`browser ${side.toUpperCase()} reads the invited room with its own authenticated session`,
    async () => browserSession.apiDiagnostics[side].slice(),
    (responses) => responses.some((response) => response.endpoint === "game"
      && response.status === 200 && response.hasAuthorization
      && response.playerMatchesExpected && response.roomCodeMatches === true), 8_000);
}

async function waitForBrowserMove(page, from, to, pieceLabel) {
  await page.waitForFunction(({ source, target, label }) => {
    const pieceLabels = (square) => {
      const cell = document.querySelector(`[data-sq="${square}"]`);
      if (!cell) return [];
      return Array.from(cell.querySelectorAll("[role='img'], img[alt]"))
        .map((piece) => piece.getAttribute("aria-label") ?? piece.getAttribute("alt") ?? "")
        .filter(Boolean);
    };
    return pieceLabels(source).length === 0 && pieceLabels(target).includes(label);
  }, { source: from, target: to, label: pieceLabel }, { timeout: 20_000 });
}

async function playBrowserMove(page, from, to, pieceLabel) {
  await page.locator(`[data-sq="${from}"]`).click();
  await page.locator(`[data-sq="${to}"]`).click();
  await waitForBrowserMove(page, from, to, pieceLabel);
}

async function openBrowserSessions() {
  const browser = await chromium.launch({ headless: true, args: ["--disable-dev-shm-usage"] });
  const contexts = {};
  const pages = {};
  const pageErrors = { a: [], b: [] };
  const browserPlayerIds = { a: null, b: null };
  const apiDiagnostics = { a: [], b: [] };
  try {
    for (const side of ["a", "b"]) {
      contexts[side] = await browser.newContext({ viewport: { width: 1365, height: 950 } });
      pages[side] = await contexts[side].newPage();
      pages[side].on("pageerror", (error) => pageErrors[side].push(error.message));
      pages[side].on("response", (response) => {
        const responseUrl = new URL(response.url());
        const authEndpoint = responseUrl.pathname.endsWith("/functions/v1/username-auth/api/auth");
        const isGameEndpoint = responseUrl.pathname.includes("/functions/v1/ultimate-chess-api/api/games/");
        if (!authEndpoint && !isGameEndpoint) return;
        void (async () => {
          const requestHeaders = await response.request().allHeaders();
          let payload = null;
          try { payload = await response.json(); } catch { /* Keep status-only diagnostics for non-JSON responses. */ }
          if (authEndpoint && Number.isInteger(payload?.me?.id)) browserPlayerIds[side] = payload.me.id;
          const encodedCode = isGameEndpoint ? responseUrl.pathname.match(/\/api\/games\/([^/]+)$/)?.[1] : null;
          let decodedCode = encodedCode ?? "";
          try { decodedCode = decodeURIComponent(decodedCode); } catch { /* Report only whether it matches the test room. */ }
          apiDiagnostics[side].push({
            endpoint: authEndpoint ? "auth" : "game",
            status: response.status(),
            hasAuthorization: Boolean(requestHeaders.authorization),
            playerMatchesExpected: browserPlayerIds[side] === profiles[side].id,
            roomCodeMatches: isGameEndpoint && activeGameCode ? decodedCode.toUpperCase() === activeGameCode : null,
            error: typeof payload?.error === "string" ? payload.error : null,
          });
          if (apiDiagnostics[side].length > 20) apiDiagnostics[side].shift();
        })();
      });
    }
    await Promise.all([loginInBrowser(pages.a, "a"), loginInBrowser(pages.b, "b")]);
    return {
      browser,
      contexts,
      pages,
      pageErrors,
      browserPlayerIds,
      apiDiagnostics,
      async close() {
        await browser.close();
      },
    };
  } catch (error) {
    await browser.close();
    throw error;
  }
}

async function createAndJoinFromBrowser(browserSession) {
  const { pages } = browserSession;
  await pages.a.getByRole("button", { name: /Desafiar/ }).click();
  try {
    await pages.a.waitForURL(isRoomPage, { timeout: 20_000 });
  } catch {
    throw new Error(`A's challenge navigation did not reach the published room route (path=${new URL(pages.a.url()).pathname})`);
  }
  const code = new URL(pages.a.url()).searchParams.get("code")?.toUpperCase() ?? "";
  assert.match(code, /^[A-F0-9]{32}$/, "A created a 128-bit invite from the published multiplayer UI");
  gameCodes.add(code);
  activeGameCode = code;

  const [waitingA, waitingB] = await Promise.all([room(sessions.a, code), room(sessions.b, code)]);
  assert.equal(waitingA.code, waitingB.code, "both users opened the same waiting game");
  assert.equal(waitingA.status, "waiting");
  assert.equal(waitingB.status, "waiting");
  assert.equal(waitingA.me === "w" || waitingA.me === "b", true, "A owns one seat before B joins");
  assert.equal(waitingB.me, null, "B is not a player until accepting the invite");
  assert.equal(waitingA.inviteeId, profiles.b.id, "invite is addressed to B");

  try {
    await pages.a.getByText(/Aguardando adversário/).waitFor({ state: "visible", timeout: 20_000 });
  } catch {
    const uiText = (await pages.a.locator("body").innerText()).replaceAll(code, "[room]")
      .replaceAll(usernames.a, "A").replaceAll(usernames.b, "B").replace(/\s+/g, " ").slice(0, 450);
    const alerts = await pages.a.getByRole("alert").allTextContents();
    const browserUrl = new URL(pages.a.url());
    throw new Error(`A's published UI did not render its waiting room (path=${browserUrl.pathname}, queryMatchesRoom=${browserUrl.searchParams.get("code") === code}, status=${waitingA.status}, seat=${waitingA.me}, browserPlayerMatchesA=${browserSession.browserPlayerIds.a === profiles.a.id}, api=${JSON.stringify(browserSession.apiDiagnostics.a.slice(-10))}, alerts=${JSON.stringify(alerts)}, ui=${JSON.stringify(uiText)})`);
  }

  const inviteText = pages.b.getByText(/te desafiou:/);
  await inviteText.waitFor({ state: "visible", timeout: 20_000 });
  const inviteState = await waitUntil("friend invite delivered to B", () => apiGet("/api/social", sessions.b),
    (data) => Array.isArray(data.invites) && data.invites.some((invite) => invite.code === code));
  assert.equal(inviteState.invites.find((invite) => invite.code === code)?.from, usernames.a, "B received A's invite");

  await pages.b.getByRole("link", { name: "Aceitar", exact: true }).click();
  await pages.b.waitForURL((url) => url.pathname.includes("/multiplayer/room/") && url.searchParams.get("code") === code, { timeout: 20_000 });
  await pages.b.getByRole("button", { name: "Entrar na partida", exact: true }).click();
  await Promise.all([waitForBoard(pages.a), waitForBoard(pages.b)]);

  const [activeA, activeB] = await Promise.all([room(sessions.a, code), room(sessions.b, code)]);
  assert.equal(activeA.status, "active");
  assert.equal(activeB.status, "active");
  assert.equal(activeA.code, activeB.code, "A and B joined the same room");
  assert.equal(activeA.white.id, activeA.me === "w" ? profiles.a.id : profiles.b.id);
  assert.equal(activeA.black.id, activeA.me === "b" ? profiles.a.id : profiles.b.id);
  assert.equal(activeB.me, activeA.me === "w" ? "b" : "w");
  assert.deepEqual(await browserBoard(pages.a), await browserBoard(pages.b), "both browser clients render the same initial board");
  await Promise.all([assertBrowserRoomRead(browserSession, "a"), assertBrowserRoomRead(browserSession, "b")]);
  assert.equal(new URL(pages.a.url()).searchParams.get("code"), code);
  assert.equal(new URL(pages.b.url()).searchParams.get("code"), code);
  await Promise.all([assertNoVisibleUiErrors(pages.a, "A's room"), assertNoVisibleUiErrors(pages.b, "B's room")]);

  const whiteSide = activeA.me === "w" ? "a" : "b";
  const blackSide = whiteSide === "a" ? "b" : "a";
  return { code, activeA, activeB, whiteSide, blackSide };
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
      eventReceivedAt.set(payload.new, performance.now());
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
  // These clients are ephemeral and non-persistent. signOut({ scope: "local" }) still revokes
  // their refresh tokens server-side, invalidating sessions needed by later E2E phases.
}

async function playAndVerify({ actor, recipient, receiverWatcher, code, move, ply }) {
  const requestStartedAt = performance.now();
  const result = await apiPost(`/api/games/${code}`, { action: "move", ...move }, actor);
  const responseReceivedAt = performance.now();
  assert.equal(result.data.ok, true, `ply ${ply} accepted by the server`);
  const event = await receiverWatcher.waitForPly(ply);
  const realtimeReceivedAt = eventReceivedAt.get(event) ?? performance.now();
  const latency = {
    apiRoundTripMs: responseReceivedAt - requestStartedAt,
    requestToRealtimeMs: realtimeReceivedAt - requestStartedAt,
  };
  moveLatencySamples.push(latency);
  console.log(`ONLINE_MOVE_LATENCY ply=${ply} api_rtt_ms=${latency.apiRoundTripMs.toFixed(1)} request_to_realtime_ms=${latency.requestToRealtimeMs.toFixed(1)}`);
  assert.equal(event.code, code, `Realtime event for ply ${ply} is for the same room`);
  const [senderView, recipientView] = await Promise.all([room(actor, code), room(recipient, code)]);
  assert.equal(senderView.moves.length, ply, `sender sees ply ${ply}`);
  assert.equal(recipientView.moves.length, ply, `recipient sees ply ${ply}`);
  assert.equal(senderView.fen, recipientView.fen, `both users see the same FEN at ply ${ply}`);
  assert.equal(senderView.fen, event.fen, `Realtime event carries the persisted FEN at ply ${ply}`);
  assert.deepEqual(senderView.moves, recipientView.moves, `both users see the same history at ply ${ply}`);
  return { senderView, recipientView };
}

function percentile(values, fraction) {
  if (!values.length) return 0;
  const sorted = [...values].sort((left, right) => left - right);
  return sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * fraction) - 1)];
}

function moveLatencySummary() {
  const apiRtts = moveLatencySamples.map((sample) => sample.apiRoundTripMs);
  const realtimeLatencies = moveLatencySamples.map((sample) => sample.requestToRealtimeMs);
  return `Measured live move latency over ${moveLatencySamples.length} moves: API RTT p50=${percentile(apiRtts, 0.5).toFixed(1)}ms p95=${percentile(apiRtts, 0.95).toFixed(1)}ms; request-to-Realtime p50=${percentile(realtimeLatencies, 0.5).toFixed(1)}ms p95=${percentile(realtimeLatencies, 0.95).toFixed(1)}ms.`;
}

async function cleanupGame() {
  if (!sessions.a) return;
  for (const code of gameCodes) {
    try {
      const current = await room(sessions.a, code);
      if (current.status === "waiting") {
        await callFunction("ultimate-chess-api", `/api/games/${code}`, {
          method: "POST", body: { action: "cancel" }, token: sessions.a.access_token,
        });
      } else if (current.status === "active") {
        await callFunction("ultimate-chess-api", `/api/games/${code}`, {
          method: "POST", body: { action: "resign" }, token: sessions.a.access_token,
        });
      }
    } catch { /* The CI emits the unique test prefix so remaining DB rows can be cleaned explicitly. */ }
  }
}

async function verifyCancellation() {
  const created = await apiPost("/api/games", {
    variant: "standard", minutes: 0, inc: 0, isPublic: false, inviteeId: profiles.b.id,
  }, sessions.a);
  const code = String(created.data.code ?? "").toUpperCase();
  assert.match(code, /^[A-F0-9]{32}$/, "a private room was created for the cancellation test");
  gameCodes.add(code);
  const [waitingA, waitingB] = await Promise.all([room(sessions.a, code), room(sessions.b, code)]);
  assert.equal(waitingA.status, "waiting", "the creator sees the waiting room");
  assert.equal(waitingB.status, "waiting", "the invited user can read the waiting room");

  const forbidden = await callFunction("ultimate-chess-api", `/api/games/${code}`, {
    method: "POST", body: { action: "cancel" }, token: sessions.b.access_token,
  });
  assert.equal(forbidden.response.status, 403, "the invitee cannot cancel the creator's room");

  const cancelled = await apiPost(`/api/games/${code}`, { action: "cancel" }, sessions.a);
  assert.equal(cancelled.data.ok, true, "the creator can cancel an unjoined room");
  const [cancelledA, cancelledB] = await Promise.all([room(sessions.a, code), room(sessions.b, code)]);
  assert.equal(cancelledA.status, "cancelled", "the creator sees the persisted cancelled state");
  assert.equal(cancelledB.status, "cancelled", "the invitee sees the same cancelled state");
  assert.match(cancelledA.reason, /cancelada pelo criador/i);
}

async function verifyTournamentFlow() {
  const tournament = await apiPost("/api/tournaments", {
    name: `${testPrefix} cup`, format: "elim", variant: "standard", minutes: 1, inc: 0,
  }, sessions.a);
  const id = Number(tournament.data.id);
  assert.ok(Number.isSafeInteger(id) && id > 0, "the tournament creation returns an ID");
  tournamentIds.add(id);

  const beforeJoin = await apiGet(`/api/tournaments/${id}`, sessions.a);
  assert.equal(beforeJoin.tournament.status, "open", "a new elimination tournament is open");
  assert.equal(beforeJoin.players.length, 1, "the creator is registered automatically");
  await apiPost(`/api/tournaments/${id}`, { action: "join" }, sessions.b);
  await waitForNotification(sessions.a, "creator receives the tournament-join notification",
    (item) => item.kind === "tournament_join" && item.href === `/tournaments/0/?id=${id}`);

  await apiPost(`/api/tournaments/${id}`, { action: "start" }, sessions.a);
  const started = await apiGet(`/api/tournaments/${id}`, sessions.a);
  assert.equal(started.tournament.status, "running", "the creator starts the tournament");
  assert.equal(started.tournament.round, 1, "the first round is committed");
  assert.equal(started.players.length, 2, "both users are registered");
  assert.equal(started.matches.length, 1, "two players produce one first-round match");
  const match = started.matches[0];
  assert.equal(match.result, "*", "the tournament match is initially unresolved");
  assert.ok(match.gameCode, "the first-round match has a persisted game");
  const code = String(match.gameCode).toUpperCase();
  gameCodes.add(code);
  const [gameA, gameB] = await Promise.all([room(sessions.a, code), room(sessions.b, code)]);
  assert.equal(gameA.status, "active", "the first tournament match starts immediately");
  assert.equal(gameA.code, gameB.code, "both users see the same tournament game");
  assert.deepEqual(gameA.moves, gameB.moves, "both users see the same initial tournament position");
  assert.deepEqual(new Set([gameA.white.id, gameA.black.id]), new Set([profiles.a.id, profiles.b.id]));
  await Promise.all([
    waitForNotification(sessions.a, "A receives the tournament-started notification",
      (item) => item.kind === "tournament_started" && item.href === `/tournaments/0/?id=${id}`),
    waitForNotification(sessions.b, "B receives the tournament-started notification",
      (item) => item.kind === "tournament_started" && item.href === `/tournaments/0/?id=${id}`),
  ]);

  await apiPost(`/api/games/${code}`, { action: "resign" }, sessions.a);
  const [finishedGameA, finishedGameB, finishedTournamentA, finishedTournamentB] = await Promise.all([
    room(sessions.a, code),
    room(sessions.b, code),
    apiGet(`/api/tournaments/${id}`, sessions.a),
    apiGet(`/api/tournaments/${id}`, sessions.b),
  ]);
  assert.equal(finishedGameA.status, "finished", "resignation finishes the tournament match");
  assert.equal(finishedGameA.status, finishedGameB.status, "both users see the finished match");
  assert.equal(finishedTournamentA.tournament.status, "finished", "the two-player elimination tournament finalizes");
  assert.equal(finishedTournamentB.tournament.status, "finished", "the other user sees tournament finalization");
  assert.equal(finishedTournamentA.tournament.winnerId, profiles.b.id, "the non-resigning player wins the elimination tournament");
  assert.equal(finishedTournamentA.matches[0].result, finishedGameA.result, "the tournament records the persisted game result");
  for (const side of ["a", "b"]) {
    await waitForNotification(sessions[side], `${side.toUpperCase()} receives the tournament match-result notification`,
      (item) => item.kind === "tournament_match" && item.href === `/tournaments/0/?id=${id}`);
    await waitForNotification(sessions[side], `${side.toUpperCase()} receives the tournament-finished notification`,
      (item) => item.kind === "tournament_finished" && item.href === `/tournaments/0/?id=${id}`);
  }
}

async function verifyRoomExpiry() {
  const requestedAt = Date.now();
  const challenge = await apiPost("/api/social", {
    action: "challenge", friendId: profiles.b.id, variant: "standard", minutes: 0, inc: 0,
  }, sessions.a);
  const code = String(challenge.data.code ?? "").toUpperCase();
  assert.match(code, /^[A-F0-9]{32}$/, "a private waiting room was created for expiry testing");
  gameCodes.add(code);
  const [waitingA, waitingB] = await Promise.all([room(sessions.a, code), room(sessions.b, code)]);
  assert.equal(waitingA.status, "waiting", "the room is joinable before the ten-minute limit");
  assert.equal(waitingB.status, "waiting", "the invitee can see the unexpired room");

  const expirationAt = requestedAt + WAITING_ROOM_TTL_MS;
  if (Date.now() < expirationAt) await new Promise((resolve) => setTimeout(resolve, expirationAt - Date.now()));
  const deadline = Date.now() + 90_000;
  let expired = null;
  while (Date.now() < deadline) {
    expired = await room(sessions.a, code);
    if (expired.status === "expired") break;
    assert.equal(expired.status, "waiting", "only the waiting-room TTL may expire an unjoined room");
    await new Promise((resolve) => setTimeout(resolve, 5_000));
  }
  assert.equal(expired?.status, "expired", "the room expires after ten minutes without an opponent");
  assert.match(expired?.reason ?? "", /expirada ap[oó]s 10 minutos/i);
  for (const side of ["a", "b"]) {
    await waitForNotification(sessions[side], `${side.toUpperCase()} receives the expired-room notification`,
      (item) => item.kind === "game_expired" && item.href === "/multiplayer/");
  }
}

async function main() {
  let browserSession = null;
  try {
    failedPhase = "create two real Supabase Auth accounts";
    await registerUsers();
    assert.notEqual(profiles.a.id, profiles.b.id, "A and B are distinct Supabase users");

    failedPhase = "create and accept the friendship";
    const add = await apiPost("/api/social", { action: "add", name: usernames.b }, sessions.a);
    assert.equal(add.data.ok, true, "A sent B a friend request");
    await waitForNotification(sessions.b, "B receives the friend-request notification",
      (item) => item.kind === "friend_request" && item.href === "/community/");
    const pending = await waitUntil("friend request", () => apiGet("/api/social", sessions.b),
      (data) => Array.isArray(data.incoming) && data.incoming.some((item) => item.player?.id === profiles.a.id));
    const relation = pending.incoming.find((item) => item.player?.id === profiles.a.id);
    assert.ok(Number.isInteger(relation?.relId), "B received A's friend request ID");
    const accepted = await apiPost("/api/social", { action: "accept", relId: relation.relId }, sessions.b);
    assert.equal(accepted.data.ok, true, "B accepted the friend request");
    await waitForNotification(sessions.a, "A receives the friend-accepted notification",
      (item) => item.kind === "friend_accepted" && item.href === "/community/");
    await waitUntil("accepted friendship visible to A", () => apiGet("/api/social", sessions.a),
      (data) => Array.isArray(data.friends) && data.friends.some((item) => item.player?.id === profiles.b.id && item.status === "friend"));

    failedPhase = "log in as A and B in separate browser contexts";
    browserSession = await openBrowserSessions();
    failedPhase = "A creates a friend challenge, B accepts it in the published UI, and both join";
    const { code, activeA, activeB, whiteSide, blackSide } = await createAndJoinFromBrowser(browserSession);
    assert.deepEqual(activeA.moves, activeB.moves);

    failedPhase = "read private-game invite and join notifications through /api/notifications";
    const gameInviteNotice = await waitForNotification(sessions.b, "B receives the game-invite notification",
      (item) => item.kind === "game_invite" && item.href === `/multiplayer/room/?code=${code}`);
    assert.equal(gameInviteNotice.readAt, null, "the new game-invite notification is unread");
    await waitForNotification(sessions.a, "A receives the game-joined notification",
      (item) => item.kind === "game_joined" && item.href === `/multiplayer/room/?code=${code}`);
    await apiPost("/api/notifications", { action: "read", id: gameInviteNotice.id }, sessions.b);
    const readBack = await apiNotifications(sessions.b);
    assert.ok(readBack.notifications.find((item) => item.id === gameInviteNotice.id)?.readAt,
      "the notifications route persists an explicit read action");

    failedPhase = "verify authenticated Realtime delivery and reject an out-of-turn move";
    const blackWatcher = await newRealtimeWatcher(blackSide, code, "before-first-move");
    const first = await playAndVerify({
      actor: sessions[whiteSide],
      recipient: sessions[blackSide],
      receiverWatcher: blackWatcher,
      code,
      move: { from: "e2", to: "e4" },
      ply: 1,
    });
    assert.equal(first.senderView.fen.split(/\s+/)[1], "b", "turn changes to Black after White's move");
    const outOfTurn = await callFunction("ultimate-chess-api", `/api/games/${code}`, {
      method: "POST", body: { action: "move", from: "e7", to: "e5" }, token: sessions[whiteSide].access_token,
    });
    assert.equal(outOfTurn.response.status, 400, "White's next move is rejected while Black owns the turn");
    assert.match(outOfTurn.payload?.error ?? "", /N[aã]o [eé] a sua vez/i, "server reports a turn violation instead of accepting it");
    const afterRejectedTurn = await room(sessions[blackSide], code);
    assert.equal(afterRejectedTurn.moves.length, 1, "rejected move did not alter the persisted game");

    failedPhase = "Black replies and White receives the persisted move over Realtime";
    const whiteWatcher = await newRealtimeWatcher(whiteSide, code, "before-second-move");
    const second = await playAndVerify({
      actor: sessions[blackSide],
      recipient: sessions[whiteSide],
      receiverWatcher: whiteWatcher,
      code,
      move: { from: "e7", to: "e5" },
      ply: 2,
    });
    assert.equal(second.senderView.fen.split(/\s+/)[1], "w", "turn changes back to White after Black's move");
    await whiteWatcher.close();
    await blackWatcher.close();

    failedPhase = "refresh both browser pages and restore their authenticated sessions and game";
    await Promise.all([
      reloadSession("a"),
      reloadSession("b"),
      browserSession.pages.a.reload(),
      browserSession.pages.b.reload(),
    ]);
    await Promise.all([waitForBoard(browserSession.pages.a), waitForBoard(browserSession.pages.b)]);
    const [reloadedA, reloadedB] = await Promise.all([room(sessions.a, code), room(sessions.b, code)]);
    assert.equal(reloadedA.status, "active");
    assert.equal(reloadedA.fen, reloadedB.fen, "refresh restores the same board for both users");
    assert.deepEqual(reloadedA.moves, reloadedB.moves, "refresh restores the same move history");
    assert.equal(reloadedA.moves.length, 2);
    assert.deepEqual(await browserBoard(browserSession.pages.a), await browserBoard(browserSession.pages.b), "refreshed browsers render the same board");
    await Promise.all([
      assertNoVisibleUiErrors(browserSession.pages.a, "A after refresh"),
      assertNoVisibleUiErrors(browserSession.pages.b, "B after refresh"),
    ]);

    failedPhase = "reconnect Realtime after disconnect and continue on the same persisted game";
    const reconnectBlackWatcher = await newRealtimeWatcher(blackSide, code, "after-reload");
    const reconnectWhiteWatcher = await newRealtimeWatcher(whiteSide, code, "after-reload");
    const third = await playAndVerify({
      actor: sessions[whiteSide],
      recipient: sessions[blackSide],
      receiverWatcher: reconnectBlackWatcher,
      code,
      move: { from: "g1", to: "f3" },
      ply: 3,
    });
    assert.equal(third.senderView.fen.split(/\s+/)[1], "b");
    await reconnectBlackWatcher.close(); // Black deliberately drops its Realtime channel.
    await new Promise((resolve) => setTimeout(resolve, 500));
    const fourth = await playAndVerify({
      actor: sessions[blackSide],
      recipient: sessions[whiteSide],
      receiverWatcher: reconnectWhiteWatcher,
      code,
      move: { from: "b8", to: "c6" },
      ply: 4,
    });
    assert.equal(fourth.senderView.fen.split(/\s+/)[1], "w");
    const returnedBlackWatcher = await newRealtimeWatcher(blackSide, code, "after-disconnect");
    const [returnViewA, returnViewB] = await Promise.all([room(sessions.a, code), room(sessions.b, code)]);
    assert.equal(returnViewA.fen, returnViewB.fen, "reconnected Black loads the current board");
    assert.equal(returnViewB.moves.length, 4, "reconnected Black restores the complete history");
    const fifth = await playAndVerify({
      actor: sessions[whiteSide],
      recipient: sessions[blackSide],
      receiverWatcher: returnedBlackWatcher,
      code,
      move: { from: "f1", to: "c4" },
      ply: 5,
    });
    assert.equal(fifth.senderView.fen.split(/\s+/)[1], "b");
    const sixth = await playAndVerify({
      actor: sessions[blackSide],
      recipient: sessions[whiteSide],
      receiverWatcher: reconnectWhiteWatcher,
      code,
      move: { from: "g8", to: "f6" },
      ply: 6,
    });
    assert.equal(sixth.senderView.status, "active");
    await reconnectWhiteWatcher.close();
    await returnedBlackWatcher.close();

    failedPhase = "play from the published browser UI, disconnect Black, and restore the latest board";
    const whitePage = browserSession.pages[whiteSide];
    const blackPage = browserSession.pages[blackSide];
    await Promise.all([
      waitForBrowserMove(whitePage, "g8", "f6", "Cavalo preta"),
      waitForBrowserMove(blackPage, "g8", "f6", "Cavalo preta"),
    ]);
    await blackPage.close();
    await playBrowserMove(whitePage, "g2", "g3", "Peão branca");
    const blackPageAfterReconnect = await browserSession.contexts[blackSide].newPage();
    blackPageAfterReconnect.on("pageerror", (error) => browserSession.pageErrors[blackSide].push(error.message));
    browserSession.pages[blackSide] = blackPageAfterReconnect;
    await blackPageAfterReconnect.goto(roomUrl(code), { waitUntil: "domcontentloaded" });
    await waitForBoard(blackPageAfterReconnect);
    await waitForBrowserMove(blackPageAfterReconnect, "g2", "g3", "Peão branca");
    assert.deepEqual(await browserBoard(whitePage), await browserBoard(blackPageAfterReconnect), "reconnected Black restores the same board after White moved offline");
    await playBrowserMove(blackPageAfterReconnect, "d7", "d6", "Peão preta");
    await waitForBrowserMove(whitePage, "d7", "d6", "Peão preta");
    assert.deepEqual(await browserBoard(whitePage), await browserBoard(blackPageAfterReconnect), "Black's UI reply synchronizes back to White");
    const [finalA, finalB] = await Promise.all([room(sessions.a, code), room(sessions.b, code)]);
    assert.equal(finalA.moves.length, 8, "the real game persisted all eight plies");
    assert.equal(finalA.fen, finalB.fen, "both users have the same final persisted board");
    assert.deepEqual(finalA.moves, finalB.moves, "both users have the same final move history");

    for (const side of ["a", "b"]) {
      assert.deepEqual(browserSession.pageErrors[side], [], `browser ${side.toUpperCase()} had no uncaught page errors`);
      await assertNoVisibleUiErrors(browserSession.pages[side], `browser ${side.toUpperCase()} at the end of the game`);
    }

    failedPhase = "verify creator-only cancellation of an unjoined room";
    await verifyCancellation();

    failedPhase = "complete a two-user elimination tournament and read its notifications";
    await verifyTournamentFlow();

    await browserSession.close();
    browserSession = null;
    await closeAllRealtime();

    failedPhase = "verify ten-minute waiting-room expiry and notifications for both users";
    await verifyRoomExpiry();

    failedPhase = "complete the real two-account online suite";
    const browserSite = process.env.ONLINE_E2E_SITE_SOURCE === "branch-build"
      ? "current GitHub Pages static build served locally"
      : "published GitHub Pages UI";
    const summary = `Two distinct Supabase users signed in through the ${browserSite}; friendship and authenticated notifications including read-state updates; invite acceptance and creator-only cancellation; eight persisted legal plies, turn rejection, Realtime delivery both ways, browser refresh and reconnect; two-player elimination tournament start/result/finalization; ten-minute waiting-room expiry and notifications to both users. ${moveLatencySummary()}`;
    console.log(`ONLINE GAMES E2E PASSED: ${summary}`);
    console.log(`::notice title=ONLINE_GAMES_E2E_PASSED::${summary}`);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unexpected failure";
    const safeMessage = message.replace(/[\r\n]/g, " ").slice(0, 600);
    console.error(`ONLINE GAMES E2E FAILED at ${failedPhase}: ${safeMessage}`);
    console.log(`::error title=Online games E2E (${failedPhase})::${safeMessage}`);
    process.exitCode = 1;
  } finally {
    await browserSession?.close().catch(() => undefined);
    await cleanupGame();
    await closeAllRealtime();
    // Include the unique prefix even if a failure happened before creating the game;
    // remove matching rows/users with a targeted Supabase SQL cleanup after the CI run.
    console.log(`::notice title=ONLINE_GAMES_E2E_CLEANUP::prefix=${testPrefix};users=${usernames.a},${usernames.b};room_count=${gameCodes.size};tournament_count=${tournamentIds.size}`);
  }
}

await main();
