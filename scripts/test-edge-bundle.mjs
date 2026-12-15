import assert from "node:assert/strict";
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const apiDir = path.join(root, "supabase/functions/ultimate-chess-api");
const authDir = path.join(root, "supabase/functions/username-auth");
const apiBundlePath = path.join(apiDir, ".generated.js");
const authBundlePath = path.join(authDir, ".generated.js");
const deployApiBundlePath = path.join(root, "supabase/deploy/ultimate-chess-api.bundle.js");
const apiRuntimePath = path.join(apiDir, `.runtime-probe-${process.pid}.mjs`);
const authRuntimePath = path.join(authDir, `.runtime-probe-${process.pid}.mjs`);
const apiBundle = readFileSync(apiBundlePath, "utf8");
const authBundle = readFileSync(authBundlePath, "utf8");
const deployApiBundle = readFileSync(deployApiBundlePath, "utf8");
assert.equal(deployApiBundle, apiBundle, "the committed deploy bundle must match the current API entrypoint build exactly");

function prepareBundleForLocalSmoke(bundle, name) {
  const sdkImport = bundle.match(/^import\s*\{\s*createClient(?:\s+as\s+([A-Za-z_$][\w$]*))?\s*\}\s*from\s*["']npm:@supabase\/supabase-js@2["'];\s*/);
  assert.ok(sdkImport, `${name} must have one direct static Deno npm SDK import`);
  const moduleCode = bundle.slice(sdkImport[0].length)
    .replace(/from"npm:chess\.js@[^\"]+"/g, 'from"chess.js"');
  assert.doesNotMatch(bundle, /\bnew\s+Function\s*\(/,
    `${name} must not load its handler through dynamic code evaluation`);
  assert.doesNotMatch(bundle, /\bDecompressionStream\s*\(/,
    `${name} must not require a compressed dynamic loader`);
  assert.doesNotMatch(bundle, /\bimport\s*\(\s*["']data:/,
    `${name} must not load the handler from a data URL`);
  assert.equal((bundle.match(/\bDeno\.serve\s*\(/g) ?? []).length, 1,
    `${name} must expose one direct Deno.serve entrypoint`);

  // Node cannot resolve Deno's npm: scheme. Replace the chess package
  // specifier with its installed Node equivalent in this temporary smoke copy;
  // the Supabase SDK remains stubbed, while real Deno imports are checked by
  // deno check and the production smoke after deployment.
  const importedName = sdkImport[1] ?? "createClient";
  const testBinding = `const ${importedName} = () => { throw new Error("Supabase SDK must not initialize in this configuration-only smoke test."); };\n`;
  return testBinding + moduleCode;
}

const apiRuntimeBundle = prepareBundleForLocalSmoke(apiBundle, "the API bundle");
const authRuntimeBundle = prepareBundleForLocalSmoke(authBundle, "the auth bundle");

// Exercise the exact generated ESM except for the isolated Deno-only npm import.
writeFileSync(apiRuntimePath, apiRuntimeBundle);
writeFileSync(authRuntimePath, authRuntimeBundle);
const previousDeno = globalThis.Deno;

globalThis.Deno = {
  env: { get: () => undefined },
  serve() {
    return { finished: Promise.resolve() };
  },
};

try {
  let apiHandler;
  globalThis.Deno.serve = (handler) => {
    apiHandler = handler;
    return { finished: Promise.resolve() };
  };
  await import(`${pathToFileURL(apiRuntimePath).href}?probe=${Date.now()}`);
  assert.equal(typeof apiHandler, "function", "the direct API module registers its request handler");

  const origin = "https://thatdp.github.io";
  for (const [pathName, method, requestHeaders] of [
    ["/api/games?view=public", "GET", "apikey, authorization"],
    ["/api/tournaments", "POST", "apikey, authorization, content-type"],
    ["/api/tournaments?id=1", "DELETE", "apikey, authorization"],
    ["/api/notifications", "GET", "apikey, authorization"],
  ]) {
    const response = await apiHandler(new Request(`https://example.supabase.co/functions/v1/ultimate-chess-api${pathName}`, {
      method: "OPTIONS",
      headers: {
        Origin: origin,
        "Access-Control-Request-Method": method,
        "Access-Control-Request-Headers": requestHeaders,
      },
    }));
    assert.equal(response.status, 204, `direct API bundle preflight for ${pathName}`);
    assert.equal(response.headers.get("Access-Control-Allow-Origin"), origin);
  }

  const health = await apiHandler(new Request("https://example.supabase.co/functions/v1/ultimate-chess-api/api/health", {
    headers: { Origin: origin },
  }));
  assert.equal(health.status, 503, "a missing local secret is reported as configuration, not startup failure");
  assert.equal((await health.json()).error, "O backend Supabase ainda não está pronto.");

  const deniedOrigin = await apiHandler(new Request("https://example.supabase.co/functions/v1/ultimate-chess-api/api/games", {
    method: "OPTIONS",
    headers: {
      Origin: "https://untrusted.example",
      "Access-Control-Request-Method": "GET",
      "Access-Control-Request-Headers": "apikey",
    },
  }));
  assert.equal(deniedOrigin.status, 403, "the direct API bundle preserves the CORS origin allowlist");

  let authHandler;
  globalThis.Deno.serve = (handler) => {
    authHandler = handler;
    return { finished: Promise.resolve() };
  };
  await import(`${pathToFileURL(authRuntimePath).href}?probe=${Date.now()}`);
  assert.equal(typeof authHandler, "function", "the direct auth module registers its request handler");

  const authPreflight = await authHandler(new Request("https://example.supabase.co/functions/v1/username-auth/api/auth", {
    method: "OPTIONS",
    headers: {
      Origin: origin,
      "Access-Control-Request-Method": "GET",
      "Access-Control-Request-Headers": "authorization, apikey",
    },
  }));
  assert.equal(authPreflight.status, 204, "the direct auth bundle handles preflight without credentials");
  assert.equal(authPreflight.headers.get("Access-Control-Allow-Origin"), origin);

  const authProfile = await authHandler(new Request("https://example.supabase.co/functions/v1/username-auth/api/auth", {
    headers: { Origin: origin },
  }));
  assert.equal(authProfile.status, 503, "the auth handler reports missing local secrets, not startup failure");

  console.log("Edge bundle smoke passed: both direct Deno ESM entrypoints register; Deno-only npm imports are adapted for Node; API/auth preflights and guarded local configuration responses pass.");
} finally {
  if (previousDeno === undefined) delete globalThis.Deno;
  else globalThis.Deno = previousDeno;
  rmSync(apiRuntimePath, { force: true });
  rmSync(authRuntimePath, { force: true });
}
