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
