export const IS_GITHUB_PAGES = process.env.NEXT_PUBLIC_GITHUB_PAGES === "true";

const configuredBasePath = process.env.NEXT_PUBLIC_BASE_PATH || (IS_GITHUB_PAGES ? "/Ultimate-Chess" : "");
const publicBasePath = IS_GITHUB_PAGES ? configuredBasePath.replace(/\/$/, "") : "";

export const PAGES_BACKEND_MESSAGE =
  "Este recurso online precisa de um servidor Node.js e PostgreSQL; o GitHub Pages publica apenas os recursos locais e estáticos.";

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
