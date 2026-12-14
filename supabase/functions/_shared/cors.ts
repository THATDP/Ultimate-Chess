const ALLOWED_ORIGINS = new Set([
  "https://thatdp.github.io",
  "http://localhost:3000",
  "http://127.0.0.1:3000",
]);

const ALLOWED_REQUEST_HEADERS = new Set([
  "authorization",
  "apikey",
  "content-type",
  "x-client-info",
  "x-supabase-api-version",
]);

export const API_METHODS = ["GET", "POST", "DELETE", "OPTIONS"] as const;
export const AUTH_METHODS = ["GET", "POST", "OPTIONS"] as const;

function addVary(headers: Headers, ...values: string[]) {
  const existing = (headers.get("Vary") ?? "").split(",").map((value) => value.trim()).filter(Boolean);
  const known = new Set(existing.map((value) => value.toLowerCase()));
  for (const value of values) {
    if (!known.has(value.toLowerCase())) {
      existing.push(value);
      known.add(value.toLowerCase());
    }
  }
  if (existing.length) headers.set("Vary", existing.join(", "));
}

export function corsHeaders(request: Request, methods: readonly string[]) {
  const headers = new Headers({
    "Access-Control-Allow-Methods": methods.join(", "),
    "Access-Control-Allow-Headers": [...ALLOWED_REQUEST_HEADERS].join(", "),
    "Access-Control-Max-Age": "86400",
  });
  const origin = request.headers.get("Origin");
  if (origin && ALLOWED_ORIGINS.has(origin)) headers.set("Access-Control-Allow-Origin", origin);
  addVary(headers, "Origin");
  if (request.method === "OPTIONS") {
    addVary(headers, "Access-Control-Request-Method", "Access-Control-Request-Headers");
  }
  return headers;
}

export function preflightResponse(request: Request, methods: readonly string[]) {
  const headers = corsHeaders(request, methods);
  const origin = request.headers.get("Origin");
  if (origin && !ALLOWED_ORIGINS.has(origin)) return new Response(null, { status: 403, headers });

  const methodSet = new Set(methods.map((method) => method.toUpperCase()));
  const requestedMethod = request.headers.get("Access-Control-Request-Method")?.toUpperCase();
  if (requestedMethod && !methodSet.has(requestedMethod)) return new Response(null, { status: 405, headers });

  const requestedHeaders = (request.headers.get("Access-Control-Request-Headers") ?? "")
    .split(",").map((header) => header.trim().toLowerCase()).filter(Boolean);
  if (requestedHeaders.some((header) => !ALLOWED_REQUEST_HEADERS.has(header))) {
    return new Response(null, { status: 403, headers });
  }

  return new Response(null, { status: 204, headers });
}

export function withCors(request: Request, response: Response, methods: readonly string[]) {
  const headers = new Headers(response.headers);
  headers.delete("Access-Control-Allow-Origin");
  const cors = corsHeaders(request, methods);
  for (const [name, value] of cors) {
    if (name.toLowerCase() === "vary") addVary(headers, ...value.split(",").map((part) => part.trim()).filter(Boolean));
    else headers.set(name, value);
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}
