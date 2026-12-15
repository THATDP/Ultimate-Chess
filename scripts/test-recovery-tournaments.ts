import assert from "node:assert/strict";
import { makeGame } from "../src/lib/game";
import { isUnjoinedRoomExpired, WAITING_ROOM_TTL_MS } from "../src/lib/game-lifecycle";
import { isRecoverableGame, type RecoverableGame } from "../src/lib/store";
import { planTournamentRound } from "../src/lib/tournament-pairings";

const now = 1_800_000_000_000;
const room = {
  status: "waiting",
  createdAt: now - WAITING_ROOM_TTL_MS,
  whiteId: 17,
  blackId: null,
  tournamentId: null,
};
assert.equal(isUnjoinedRoomExpired(room, now), true, "a waiting room expires at the ten-minute boundary");
assert.equal(isUnjoinedRoomExpired({ ...room, createdAt: now - WAITING_ROOM_TTL_MS + 1 }, now), false, "a room younger than ten minutes remains joinable");
assert.equal(isUnjoinedRoomExpired({ ...room, status: "active" }, now + WAITING_ROOM_TTL_MS), false, "an active game never expires while a player is thinking");
assert.equal(isUnjoinedRoomExpired({ ...room, blackId: 29 }, now + WAITING_ROOM_TTL_MS), false, "a room with both players is not an unjoined room");
assert.equal(isUnjoinedRoomExpired({ ...room, tournamentId: 4 }, now + WAITING_ROOM_TTL_MS), false, "tournament games are not room-expiry candidates");

const swissPlayers = [
  { id: 1, playerId: 11, score: 4, eliminated: false, hadBye: false },
  { id: 2, playerId: 12, score: 3, eliminated: false, hadBye: false },
  { id: 3, playerId: 13, score: 2, eliminated: false, hadBye: false },
  { id: 4, playerId: 14, score: 1, eliminated: false, hadBye: false },
  { id: 5, playerId: 15, score: 0, eliminated: false, hadBye: true },
];
const swissPairs = planTournamentRound(
  "swiss",
  swissPlayers,
  [{ whiteId: 11, blackId: 12 }, { whiteId: 13, blackId: 14 }],
  new Map([[11, 1600], [12, 1500], [13, 1400], [14, 1300], [15, 1200]]),
);
const swissAssigned = swissPairs.flatMap(([white, black]) => black === null ? [white] : [white, black]);
assert.equal(swissPairs.filter(([, black]) => black === null).length, 1, "an odd Swiss field receives exactly one bye");
assert.equal(new Set(swissAssigned).size, swissPlayers.length, "each Swiss participant is paired exactly once");
assert.equal(swissPairs.some(([a, b]) => b !== null && [a, b].sort().join("-") === "11-12"), false, "avoid a rematch when another pairing is available");
assert.equal(swissPairs.find(([, black]) => black === null)?.[0], 14, "prefer a lower-ranked player without a previous bye");

const knockoutPlayers = swissPlayers.slice(0, 5);
const knockoutPairs = planTournamentRound("elim", knockoutPlayers, [], new Map(), () => 0);
const knockoutAssigned = knockoutPairs.flatMap(([white, black]) => black === null ? [white] : [white, black]);
assert.equal(knockoutPairs.length, 3, "five eliminatory players produce two matches and one bye");
assert.equal(new Set(knockoutAssigned).size, knockoutPlayers.length, "every eliminatory player appears once");
assert.equal(knockoutPairs.filter(([, black]) => black === null).length, 1);

const config = { variant: "standard", mode: "ai" as const, color: "w" as const, personaId: "casual", level: 3, min: 5, inc: 0 };
const game = makeGame(config.variant);
const moves = [
  { from: "e2", to: "e4" },
  { from: "e7", to: "e5" },
];
for (const move of moves) assert.ok(game.play(move), "the example local/AI move is legal");
const snapshot: RecoverableGame = {
  version: 1,
  id: "recovery-test-1",
  createdAt: now - 1000,
  savedAt: now,
  config,
  human: "w",
  moves,
  whiteMs: 290_000,
  blackMs: 300_000,
  clockRunning: true,
};
assert.equal(isRecoverableGame(snapshot), true, "a valid local/AI snapshot passes storage validation");
const restored = makeGame(snapshot.config.variant, snapshot.config.startFen);
for (const move of snapshot.moves) assert.ok(restored.play(move), "the saved move sequence can be replayed");
assert.equal(restored.fen(), game.fen(), "recovery rebuilds the exact latest local position");
assert.equal(isRecoverableGame({ ...snapshot, whiteMs: Number.NaN }), false, "invalid local clock data is rejected");
assert.equal(isRecoverableGame({
  ...snapshot,
  config: { ...config, min: 180, inc: 60 },
  whiteMs: 10_860_000,
}), true, "legal increments can grow a 180-minute clock above its starting base");
assert.equal(isRecoverableGame({ ...snapshot, moves: [{ from: "z99", to: "a1" }] }), false, "invalid saved squares are rejected");

console.log("Recovery/tournament lifecycle tests passed: waiting-room TTL, active-room exclusion, tournament pairings/byes, and local game-state replay.");
