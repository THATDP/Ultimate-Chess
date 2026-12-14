export interface GameAccessContext {
  isPublic: boolean;
  creatorId: number;
  whiteId: number | null;
  blackId: number | null;
  inviteeId: number | null;
}

/**
 * Public games are visible to everyone. Targeted private invites are visible only
 * to their creator, players, or invited account. A private room without an
 * invitee is an unlisted bearer link: its high-entropy room code grants access.
 */
export function canAccessGame(game: GameAccessContext, playerId: number | null): boolean {
  if (game.isPublic) return true;
  if (playerId !== null && [game.creatorId, game.whiteId, game.blackId].includes(playerId)) return true;
  if (game.inviteeId !== null) return playerId === game.inviteeId;
  return true;
}

/** Opaque 128-bit hex capability used in shared room links. */
export function newGameCode(): string {
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("").toUpperCase();
}
