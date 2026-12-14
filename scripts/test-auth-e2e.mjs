import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

const supabaseUrl = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const publishableKey = process.env.SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "";
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";

if (!supabaseUrl || !publishableKey || !serviceRoleKey) {
  console.error("Set SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, and SUPABASE_SERVICE_ROLE_KEY in the local environment. Values are never printed.");
  process.exit(2);
}

const authUrl = `${supabaseUrl.replace(/\/$/, "")}/functions/v1/username-auth/api/auth`;
const projectRef = new URL(supabaseUrl).hostname.split(".")[0];
const internalDomain = "accounts.ultimate-chess.invalid";
const admin = createClient(supabaseUrl, serviceRoleKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});
const storageMap = new Map();
const storage = {
  getItem: async (key) => storageMap.get(key) ?? null,
  setItem: async (key, value) => { storageMap.set(key, value); },
  removeItem: async (key) => { storageMap.delete(key); },
};

function makeBrowserClient() {
  return createClient(supabaseUrl, publishableKey, {
    auth: {
      autoRefreshToken: false,
      detectSessionInUrl: false,
      persistSession: true,
      storage,
    },
  });
}

function randomPassword() {
  return randomBytes(32).toString("base64url");
}

function randomRecoveryCodes(count = 10) {
  return Array.from({ length: count }, () => randomBytes(24).toString("hex").toUpperCase().match(/.{8}/g).join("-"));
}

async function authRequest(method, body, accessToken) {
  const headers = new Headers({ apikey: publishableKey });
  if (body !== undefined) headers.set("Content-Type", "application/json");
  if (accessToken) headers.set("Authorization", `Bearer ${accessToken}`);
  const response = await fetch(authUrl, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: "no-store",
  });
  return { response, payload: await response.json().catch(() => null) };
}

async function internalEmail(username) {
  const digest = createHash("sha256").update(`${projectRef}\0${username}`).digest("hex");
  return `${digest}@${internalDomain}`;
}

async function findDisposableAuthUser(username, password) {
  const { data: profile, error: profileError } = await admin.from("players")
    .select("auth_user_id").eq("name", username).maybeSingle();
  if (profileError) throw new Error("Could not locate the disposable profile for cleanup.");
  if (!profile) return null;

  const { data, error } = await admin.auth.admin.getUserById(profile.auth_user_id);
  if (error || !data.user) throw new Error("Could not verify the disposable Auth user for cleanup.");
  const createdAt = Date.parse(data.user.created_at);
  if (data.user.email !== await internalEmail(username) || data.user.user_metadata?.name !== username
      || !Number.isFinite(createdAt) || createdAt < testStartedAt - 60_000) {
    throw new Error("Refusing to delete an account that does not match this test run.");
  }

  const verifier = createClient(supabaseUrl, publishableKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const verification = await verifier.auth.signInWithPassword({ email: data.user.email, password });
  if (verification.error || verification.data.user?.id !== data.user.id) {
    throw new Error("Could not verify ownership of the disposable account for cleanup.");
  }
  await verifier.auth.signOut({ scope: "global" });
  return data.user.id;
}

const testStartedAt = Date.now();
let username = "";
let testStep = "initialization";
let authUserId = null;
let cleanupPassword = "";
let failure = null;

try {
  // A random, non-PII username makes the test account disposable and avoids collisions.
  for (let attempt = 0; attempt < 5; attempt++) {
    username = `e2e${randomBytes(8).toString("hex")}`;
    const { data, error } = await admin.from("players").select("id").eq("name", username).maybeSingle();
    if (error) throw new Error("Could not check for a disposable username collision.");
    if (!data) break;
    username = "";
  }
  assert.ok(username, "Could not allocate a unique disposable username.");

  const originalPassword = randomPassword();
  const recoveredPassword = randomPassword();
  cleanupPassword = originalPassword;
  const rejectedPassword = randomPassword();
  const recoveryCodes = randomRecoveryCodes();
  const firstRecoveryCode = recoveryCodes[0];

  testStep = "register via username-auth";
  const registration = await authRequest("POST", {
    action: "register", username, password: originalPassword, recoveryCodes,
  });
  assert.equal(registration.response.status, 202);
  assert.equal(registration.payload?.ok, true);

  testStep = "reject case-insensitive duplicate username";
  const duplicateRegistration = await authRequest("POST", {
    action: "register", username: username.toUpperCase(), password: randomPassword(), recoveryCodes: randomRecoveryCodes(),
  });
  assert.equal(duplicateRegistration.response.status, 202);
  assert.equal(duplicateRegistration.payload?.ok, true);
  const duplicateCount = await admin.from("players").select("id", { count: "exact", head: true })
    .ilike("name", username.toUpperCase());
  assert.equal(duplicateCount.error, null);
  assert.equal(duplicateCount.count, 1);

  testStep = "login and create persistent browser session";
  const login = await authRequest("POST", { action: "login", username, password: originalPassword });
  assert.equal(login.response.status, 200);
  assert.ok(login.payload?.session?.access_token);
  assert.ok(login.payload?.session?.refresh_token);
  assert.equal(login.payload?.me?.name, username);
  assert.equal(login.payload?.me?.guest, false);

  const firstClient = makeBrowserClient();
  const { data: firstSession, error: setSessionError } = await firstClient.auth.setSession(login.payload.session);
  assert.equal(setSessionError, null);
  assert.ok(firstSession.session);

  testStep = "verify Supabase Auth user and linked player profile";
  const { data: authUser, error: authUserError } = await firstClient.auth.getUser();
  assert.equal(authUserError, null);
  assert.ok(authUser.user?.id);
  authUserId = authUser.user.id;
  const initialProfile = await authRequest("GET", undefined, firstSession.session.access_token);
  assert.equal(initialProfile.response.status, 200);
  assert.equal(initialProfile.payload?.me?.name, username);
  assert.equal(initialProfile.payload?.me?.guest, false);
  assert.ok(Number.isInteger(initialProfile.payload?.me?.id));

  testStep = "persist session across client reload";
  const reloadedClient = makeBrowserClient();
  const { data: restored, error: restoreError } = await reloadedClient.auth.getSession();
  assert.equal(restoreError, null);
  assert.equal(restored.session?.access_token, firstSession.session.access_token);
  const reloadedProfile = await authRequest("GET", undefined, restored.session.access_token);
  assert.equal(reloadedProfile.payload?.me?.name, username);

  testStep = "logout";
  const { error: logoutError } = await reloadedClient.auth.signOut({ scope: "local" });
  assert.equal(logoutError, null);
  const { data: afterLogout } = await reloadedClient.auth.getSession();
  assert.equal(afterLogout.session, null);
  const anonymousProfile = await authRequest("GET");
  assert.equal(anonymousProfile.payload?.me, null);

  testStep = "recover password with a recovery code";
  const recovery = await authRequest("POST", {
    action: "recover", username, recoveryCode: firstRecoveryCode, newPassword: recoveredPassword,
  });
  assert.equal(recovery.response.status, 200);
  cleanupPassword = recoveredPassword;
  assert.equal(recovery.payload?.ok, true);
  assert.equal(recovery.payload?.sessionsRevoked, true);

  testStep = "reject reuse of the consumed recovery code";
  const reusedCode = await authRequest("POST", {
    action: "recover", username, recoveryCode: firstRecoveryCode, newPassword: rejectedPassword,
  });
  assert.equal(reusedCode.response.status, 401);
  assert.equal(reusedCode.payload?.ok, undefined);

  testStep = "reject old password after recovery";
  const oldPasswordLogin = await authRequest("POST", { action: "login", username, password: originalPassword });
  assert.equal(oldPasswordLogin.response.status, 401);

  testStep = "login with the recovered password";
  const recoveredLogin = await authRequest("POST", { action: "login", username, password: recoveredPassword });
  assert.equal(recoveredLogin.response.status, 200);
  assert.equal(recoveredLogin.payload?.me?.name, username);
  const recoveredClient = makeBrowserClient();
  const { error: recoveredSessionError } = await recoveredClient.auth.setSession(recoveredLogin.payload.session);
  assert.equal(recoveredSessionError, null);
  await recoveredClient.auth.signOut({ scope: "local" });
} catch (error) {
  failure = error;
} finally {
  try {
    if (username) {
      const verifiedUserId = cleanupPassword ? await findDisposableAuthUser(username, cleanupPassword) : null;
      if (authUserId && authUserId !== verifiedUserId) {
        throw new Error("Refusing cleanup because the profile does not match the authenticated test user.");
      }
      if (verifiedUserId) {
        const { error } = await admin.auth.admin.deleteUser(verifiedUserId);
        if (error) throw new Error("Supabase refused cleanup of the disposable account.");
      } else if (authUserId) {
        throw new Error("Disposable profile was missing; refusing to delete an unverified Auth user.");
      }
    }
  } catch (cleanupError) {
    failure ??= cleanupError;
  }
}

if (failure) {
  console.error(`Username-auth E2E failed at step: ${testStep}. Disposable-account cleanup was attempted. No credentials or recovery codes were printed.`);
  process.exit(1);
}

console.log("Username-auth E2E passed: registration, case-insensitive uniqueness, login, profile association, persisted session, logout, recovery, one-time code rejection, and cleanup.");
