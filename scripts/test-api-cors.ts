import assert from "node:assert/strict";
import { API_METHODS, AUTH_METHODS, preflightResponse, withCors } from "../supabase/functions/_shared/cors";

async function main() {
  const productionOrigin = "https://thatdp.github.io";
  const preflightCases = [
    { path: "/api/games", method: "GET", headers: "apikey, authorization" },
    { path: "/api/games?view=public", method: "GET", headers: "apikey, authorization" },
    { path: "/api/games?view=mine", method: "GET", headers: "apikey, authorization" },
    { path: "/api/games/AAAAA", method: "GET", headers: "apikey, authorization" },
    { path: "/api/tournaments", method: "GET", headers: "apikey, authorization" },
    { path: "/api/tournaments", method: "POST", headers: "apikey, authorization, content-type" },
    { path: "/api/tournaments?id=1", method: "DELETE", headers: "apikey, authorization" },
    { path: "/api/notifications", method: "GET", headers: "apikey, authorization" },
    { path: "/api/notifications", method: "POST", headers: "apikey, authorization, content-type" },
  ];

  for (const testCase of preflightCases) {
    const request = new Request(`https://ofaowctvgryrqbxsjnie.supabase.co/functions/v1/ultimate-chess-api${testCase.path}`, {
      method: "OPTIONS",
      headers: {
        Origin: productionOrigin,
        "Access-Control-Request-Method": testCase.method,
        "Access-Control-Request-Headers": testCase.headers,
      },
    });
    const response = preflightResponse(request, API_METHODS);
    assert.equal(response.status, 204, `preflight for ${testCase.path}`);
    assert.equal(response.headers.get("Access-Control-Allow-Origin"), productionOrigin);
    assert.doesNotMatch(response.headers.get("Access-Control-Allow-Origin") ?? "", /\*/);
    assert.match(response.headers.get("Access-Control-Allow-Methods") ?? "", /\bGET\b/);
    assert.match(response.headers.get("Access-Control-Allow-Methods") ?? "", /\bPOST\b/);
    const allowedHeaders = (response.headers.get("Access-Control-Allow-Headers") ?? "").toLowerCase();
    for (const header of testCase.headers.split(",").map((value) => value.trim())) {
      assert.ok(allowedHeaders.split(",").map((value) => value.trim()).includes(header), `${header} allowed for ${testCase.path}`);
    }
    const vary = (response.headers.get("Vary") ?? "").toLowerCase();
    assert.match(vary, /(?:^|,\s*)origin(?:,|$)/);
    assert.match(vary, /access-control-request-method/);
    assert.match(vary, /access-control-request-headers/);
  }

  const authPreflight = preflightResponse(new Request("https://example.supabase.co/functions/v1/username-auth/api/auth", {
    method: "OPTIONS",
    headers: {
      Origin: productionOrigin,
      "Access-Control-Request-Method": "POST",
      "Access-Control-Request-Headers": "apikey, content-type",
    },
  }), AUTH_METHODS);
  assert.equal(authPreflight.status, 204);
  assert.equal(authPreflight.headers.get("Access-Control-Allow-Origin"), productionOrigin);

  const deniedOrigin = preflightResponse(new Request("https://example.supabase.co/functions/v1/ultimate-chess-api/api/games", {
    method: "OPTIONS",
    headers: {
      Origin: "https://untrusted.example",
      "Access-Control-Request-Method": "GET",
      "Access-Control-Request-Headers": "apikey",
    },
  }), API_METHODS);
  assert.equal(deniedOrigin.status, 403);
  assert.equal(deniedOrigin.headers.get("Access-Control-Allow-Origin"), null);

  const deniedMethod = preflightResponse(new Request("https://example.supabase.co/functions/v1/ultimate-chess-api/api/games", {
    method: "OPTIONS",
    headers: {
      Origin: productionOrigin,
      "Access-Control-Request-Method": "PATCH",
    },
  }), API_METHODS);
  assert.equal(deniedMethod.status, 405);

  const deniedHeader = preflightResponse(new Request("https://example.supabase.co/functions/v1/ultimate-chess-api/api/games", {
    method: "OPTIONS",
    headers: {
      Origin: productionOrigin,
      "Access-Control-Request-Method": "GET",
      "Access-Control-Request-Headers": "x-unapproved-header",
    },
  }), API_METHODS);
  assert.equal(deniedHeader.status, 403);

  const getRequest = new Request("https://example.supabase.co/functions/v1/ultimate-chess-api/api/games?view=public", {
    headers: { Origin: productionOrigin },
  });
  const getResponse = withCors(getRequest, new Response("{}", { headers: { "Content-Type": "application/json", Vary: "Accept-Encoding" } }), API_METHODS);
  assert.equal(getResponse.headers.get("Access-Control-Allow-Origin"), productionOrigin);
  assert.match((getResponse.headers.get("Vary") ?? "").toLowerCase(), /accept-encoding/);
  assert.match((getResponse.headers.get("Vary") ?? "").toLowerCase(), /origin/);
  assert.equal(await getResponse.text(), "{}");

  const nonBrowserResponse = withCors(new Request("https://example.supabase.co/api/games"), new Response("{}"), API_METHODS);
  assert.equal(nonBrowserResponse.headers.get("Access-Control-Allow-Origin"), null);
  assert.match((nonBrowserResponse.headers.get("Vary") ?? "").toLowerCase(), /origin/);

  console.log(`API CORS tests passed: ${preflightCases.length} game/tournament/notification preflights, username-auth, origin/method/header rejection, and response Vary.`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
