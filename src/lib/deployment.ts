export const IS_GITHUB_PAGES = process.env.NEXT_PUBLIC_GITHUB_PAGES === "true";

// These are public client identifiers (publishable key, not a secret). They are
// embedded by design in the static GitHub Pages bundle; private keys are server-only.
const PAGES_SUPABASE_URL = "https://ofaowctvgryrqbxsjnie.supabase.co";
const PAGES_SUPABASE_PUBLISHABLE_KEY = "sb_publishable_XJGOzS7Ow9z3lwqI10SGVw_26a2oMon";
export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || (IS_GITHUB_PAGES ? PAGES_SUPABASE_URL : "");
export const SUPABASE_PUBLISHABLE_KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || (IS_GITHUB_PAGES ? PAGES_SUPABASE_PUBLISHABLE_KEY : "");
export const SUPABASE_CONFIGURED = Boolean(SUPABASE_URL && SUPABASE_PUBLISHABLE_KEY);
export const ONLINE_ENABLED = SUPABASE_CONFIGURED;

const configuredBasePath = process.env.NEXT_PUBLIC_BASE_PATH || (IS_GITHUB_PAGES ? "/Ultimate-Chess" : "");
const publicBasePath = IS_GITHUB_PAGES ? configuredBasePath.replace(/\/$/, "") : "";

export const PAGES_BACKEND_MESSAGE =
  "Os recursos online precisam da configuração pública do Supabase e da função de backend. As opções locais continuam disponíveis neste navegador.";

/** Prefix a public/ asset with the repository path when running from GitHub Pages. */
export function publicAsset(path: string): string {
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  return `${publicBasePath}${normalizedPath}`;
}

/** Add the deployment prefix when a full URL is required outside next/link. */
export function withPublicBasePath(path: string): string {
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  return `${publicBasePath}${normalizedPath}`;
}

/** Static route used for room IDs, which are supplied in the query string on Pages. */
export function multiplayerRoomHref(code: string): string {
  return `/multiplayer/room/?code=${encodeURIComponent(code)}`;
}

/** Static route used for tournament IDs, which are supplied in the query string on Pages. */
export function tournamentDetailHref(id: number | string): string {
  return `/tournaments/0/?id=${encodeURIComponent(id)}`;
}
