import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const deploymentSource = readFileSync(new URL("../src/lib/deployment.ts", import.meta.url), "utf8");
function publicConstant(name) {
  const match = deploymentSource.match(new RegExp(`const\\s+${name}\\s*=\\s*[\"']([^\"']+)[\"']`));
  return match?.[1] ?? "";
}

const supabaseUrl = (process.env.NEXT_PUBLIC_SUPABASE_URL || publicConstant("PAGES_SUPABASE_URL")).replace(/\/$/, "");
const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || publicConstant("PAGES_SUPABASE_PUBLISHABLE_KEY");
const origin = "https://thatdp.github.io";
if (!supabaseUrl || !publishableKey) {
  console.error("Production smoke test needs the public Supabase URL and publishable key; no secret key is used.");
  process.exit(2);
}

const functionUrl = `${supabaseUrl}/functions/v1/ultimate-chess-api`;
const authFunctionUrl = `${supabaseUrl}/functions/v1/username-auth`;
const allowedHeaders = new Set(["authorization", "apikey", "content-type"]);
const failures = [];
const requests = [
  { path: "/api/games", method: "GET", headers: ["authorization", "apikey"] },
  { path: "/api/games?view=public", method: "GET", headers: ["authorization", "apikey"] },
  { path: "/api/games?view=mine", method: "GET", headers: ["authorization", "apikey"] },
  { path: "/api/games/AAAAA", method: "GET", headers: ["authorization", "apikey"] },
  { path: "/api/tournaments", method: "GET", headers: ["authorization", "apikey"] },
  { path: "/api/tournaments", method: "POST", headers: ["authorization", "apikey", "content-type"] },
  { path: "/api/notifications", method: "GET", headers: ["apikey"] },
];

async function check(name, action) {
  try {
    return await action();
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unexpected failure";
    failures.push(`${name}: ${message}`);
    console.error(`FAIL ${name}: ${message}`);
    return undefined;
  }
}

function requireCors(response, expectedMethod, path) {
  assert.equal(response.headers.get("Access-Control-Allow-Origin"), origin, `CORS origin for ${path}`);
  assert.doesNotMatch(response.headers.get("Access-Control-Allow-Origin") ?? "", /\*/);
  const methods = new Set((response.headers.get("Access-Control-Allow-Methods") ?? "").split(",").map((value) => value.trim().toUpperCase()));
  assert.ok(methods.has(expectedMethod), `CORS method ${expectedMethod} for ${path}`);
  const headers = new Set((response.headers.get("Access-Control-Allow-Headers") ?? "").split(",").map((value) => value.trim().toLowerCase()));
  for (const header of allowedHeaders) assert.ok(headers.has(header), `CORS header ${header} for ${path}`);
  assert.ok((response.headers.get("Vary") ?? "").split(",").some((value) => value.trim().toLowerCase() === "origin"), `Vary: Origin for ${path}`);
}

let loggedSafeFailureCategory = false;
let safeFailureCategory = null;
async function request(path, init) {
  const response = await fetch(`${functionUrl}${path}`, {
    ...init,
    cache: "no-store",
    signal: AbortSignal.timeout(20_000),
  });
  if (response.status >= 500 && !loggedSafeFailureCategory) {
    const payload = await response.clone().json().catch(() => null);
    const error = typeof payload?.error === "string" ? payload.error : "";
    const category = error === "O backend Supabase ainda não está pronto."
      ? "handler-configuration"
      : error === "Erro interno do backend Supabase."
        ? "handler-request"
        : response.status === 503 ? "function-runtime-or-gateway" : "unclassified";
    safeFailureCategory = category;
    console.error(`Production API safe diagnostic: HTTP ${response.status}, category=${category}; no response body or credentials logged.`);
    loggedSafeFailureCategory = true;
  }
  return response;
}

for (const testCase of requests) {
  await check(`OPTIONS ${testCase.path} ${testCase.method}`, async () => {
    const response = await request(testCase.path, {
      method: "OPTIONS",
      headers: {
        Origin: origin,
        "Access-Control-Request-Method": testCase.method,
        "Access-Control-Request-Headers": testCase.headers.join(", "),
      },
    });
    assert.equal(response.status, 204, `HTTP ${response.status}`);
    requireCors(response, testCase.method, testCase.path);
  });
}

await check("OPTIONS username-auth", async () => {
  const response = await fetch(`${authFunctionUrl}/api/auth`, {
    method: "OPTIONS",
    headers: {
      Origin: origin,
      "Access-Control-Request-Method": "GET",
      "Access-Control-Request-Headers": "authorization, apikey",
    },
    signal: AbortSignal.timeout(20_000),
  });
  assert.equal(response.status, 204, `HTTP ${response.status}`);
  requireCors(response, "GET", "/username-auth/api/auth");
});

async function getJson(path, expectedStatus = 200) {
  const response = await request(path, {
    method: "GET",
    headers: { Origin: origin, apikey: publishableKey },
  });
  assert.equal(response.status, expectedStatus, `HTTP ${response.status}, expected ${expectedStatus}`);
  requireCors(response, "GET", path);
  if (expectedStatus === 404) return null;
  assert.match(response.headers.get("Content-Type") ?? "", /application\/json/i, `JSON content type for ${path}`);
  return response.json();
}

await check("GET username-auth profile", async () => {
  const response = await fetch(`${authFunctionUrl}/api/auth`, {
    method: "GET",
    headers: { Origin: origin, apikey: publishableKey },
    cache: "no-store",
    signal: AbortSignal.timeout(20_000),
  });
  assert.equal(response.status, 200, `HTTP ${response.status}`);
  requireCors(response, "GET", "/username-auth/api/auth");
  assert.equal((await response.json())?.me, null, "anonymous profile lookup is explicitly unauthenticated");
});

await check("GET /api/health", async () => {
  const health = await getJson("/api/health");
  assert.equal(health?.ok, true, "database health endpoint");
});

await check("GET /api/notifications requires authentication", async () => {
  const response = await request("/api/notifications", {
    method: "GET",
    headers: { Origin: origin, apikey: publishableKey },
  });
  assert.equal(response.status, 401, `HTTP ${response.status}, expected unauthenticated 401`);
  requireCors(response, "GET", "/api/notifications");
  const payload = await response.json();
  assert.match(payload?.error ?? "", /Entre para consultar notifica/iu, "notifications are protected by authentication");
});

await check("GET public games", async () => {
  const games = await getJson("/api/games?view=public");
  assert.ok(Array.isArray(games?.open) && Array.isArray(games?.live) && Array.isArray(games?.finished), "public game lists are arrays");
});

await check("GET mine games", async () => {
  const mine = await getJson("/api/games?view=mine");
  assert.ok(Array.isArray(mine?.games), "unauthenticated mine view returns a games array");
});

await check("GET missing game", async () => {
  await getJson("/api/games/AAAAA", 404);
});

await check("GET tournaments", async () => {
  const tournaments = await getJson("/api/tournaments");
  assert.ok(Array.isArray(tournaments?.tournaments), "tournaments is an array");
  assert.ok(Array.isArray(tournaments?.ranking), "tournament ranking is an array");
});

if (failures.length) {
  console.error(`Production API smoke failed (${failures.length} checks). Details above; response bodies and credentials were not printed.`);
  const diagnostic = safeFailureCategory ? `safe-diagnostic-category=${safeFailureCategory}` : "no HTTP 5xx observed";
  const annotation = [diagnostic, ...failures].join(" | ").replace(/[\r\n]/g, " ");
  console.log(`::error title=Production API smoke::${annotation}`);
  process.exit(1);
}

console.log(`Production API smoke passed: ${requests.length + 1} OPTIONS preflights, anonymous profile, health, notification authentication gate, public/mine game lists, missing-game 404, and tournament/ranking arrays (${new URL(supabaseUrl).hostname}).`);
