import assert from "node:assert/strict";

const baseUrl = "https://thatdp.github.io/Ultimate-Chess";
const routes = [
  "/",
  "/multiplayer/",
  "/multiplayer/room/?code=SMOKE",
  "/tournaments/",
  "/tournaments/0/?id=1",
];

for (const route of routes) {
  const response = await fetch(`${baseUrl}${route}`, {
    cache: "no-store",
    redirect: "follow",
    signal: AbortSignal.timeout(20_000),
  });
  assert.equal(response.status, 200, `Pages route ${route} returned HTTP ${response.status}`);
  assert.match(response.headers.get("Content-Type") ?? "", /text\/html/i, `HTML content type for ${route}`);
  const html = await response.text();
  assert.ok(html.toLowerCase().includes("<!doctype html") || html.toLowerCase().includes("<html"), `HTML document for ${route}`);
}

console.log(`GitHub Pages smoke passed: ${routes.length} published routes including multiplayer room and tournament query-string fallbacks.`);
