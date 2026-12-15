export const WAITING_ROOM_TTL_MS = 10 * 60 * 1000;

export interface RoomLifecycleState {
  status: string;
  createdAt: number;
  whiteId: number | null;
  blackId: number | null;
  tournamentId: number | null;
}

/** An idle room expires only while waiting for a second player, never in play. */
export function isUnjoinedRoomExpired(room: RoomLifecycleState, now = Date.now()) {
  return room.status === "waiting"
    && room.tournamentId === null
    && (room.whiteId === null || room.blackId === null)
    && room.createdAt <= now - WAITING_ROOM_TTL_MS;
}

export interface ClockState {
  status: string;
  timeBase: number;
  fen: string;
  whiteMs: number;
  blackMs: number;
  lastMoveAt: number;
}

export interface ClockMoveState {
  timeBase: number;
  incrementMs: number;
  whiteMs: number;
  blackMs: number;
  lastMoveAt: number;
}

/** The active side's clock runs from the moment the room becomes active, including the first ply. */
export function remainingClock(state: ClockState, now = Date.now()) {
  let white = state.whiteMs;
  let black = state.blackMs;
  if (state.status === "active" && state.timeBase > 0) {
    const elapsed = Math.max(0, now - state.lastMoveAt);
    const turn = state.fen.trim().split(/\s+/)[1];
    if (turn === "b") black -= elapsed;
    else white -= elapsed;
  }
  return { w: white, b: black };
}

/** Deduct the mover's elapsed time on every ply, including the first one, then add increment. */
export function advanceClock(state: ClockMoveState, color: "w" | "b", now = Date.now()) {
  let whiteMs = state.whiteMs;
  let blackMs = state.blackMs;
  if (state.timeBase <= 0) return { whiteMs, blackMs, timedOut: false };

  const elapsed = Math.max(0, now - state.lastMoveAt);
  if (color === "w") whiteMs -= elapsed;
  else blackMs -= elapsed;
  if ((color === "w" ? whiteMs : blackMs) <= 0) return { whiteMs, blackMs, timedOut: true };
  if (color === "w") whiteMs += state.incrementMs;
  else blackMs += state.incrementMs;
  return { whiteMs, blackMs, timedOut: false };
}
