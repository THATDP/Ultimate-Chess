import assert from "node:assert/strict";
import { advanceClock, remainingClock } from "../src/lib/game-lifecycle";

const now = 1_800_000_000_000;
const startFen = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
const afterWhiteMoveFen = "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1";

const firstWhiteTurn = remainingClock({
  status: "active",
  timeBase: 60_000,
  fen: startFen,
  whiteMs: 60_000,
  blackMs: 60_000,
  lastMoveAt: now - 1_250,
}, now);
assert.deepEqual(firstWhiteTurn, { w: 58_750, b: 60_000 }, "White's clock runs as soon as the room is active, before the first move");

const firstBlackTurn = remainingClock({
  status: "active",
  timeBase: 60_000,
  fen: afterWhiteMoveFen,
  whiteMs: 58_000,
  blackMs: 60_000,
  lastMoveAt: now - 2_500,
}, now);
assert.deepEqual(firstBlackTurn, { w: 58_000, b: 57_500 }, "Black's clock runs after White's first move");

assert.deepEqual(remainingClock({
  status: "waiting", timeBase: 60_000, fen: startFen,
  whiteMs: 60_000, blackMs: 60_000, lastMoveAt: now - 10_000,
}, now), { w: 60_000, b: 60_000 }, "a waiting room does not consume either clock");
assert.deepEqual(remainingClock({
  status: "active", timeBase: 0, fen: startFen,
  whiteMs: 0, blackMs: 0, lastMoveAt: now - 10_000,
}, now), { w: 0, b: 0 }, "untimed games do not acquire elapsed clock time");
assert.deepEqual(remainingClock({
  status: "active", timeBase: 60_000, fen: startFen,
  whiteMs: 60_000, blackMs: 60_000, lastMoveAt: now + 1_000,
}, now), { w: 60_000, b: 60_000 }, "a future timestamp cannot add time to the active side");

assert.deepEqual(advanceClock({
  timeBase: 60_000, incrementMs: 2_000,
  whiteMs: 60_000, blackMs: 60_000, lastMoveAt: now - 1_500,
}, "w", now), {
  whiteMs: 60_500, blackMs: 60_000, timedOut: false,
}, "the first White move deducts elapsed time before applying increment");
assert.deepEqual(advanceClock({
  timeBase: 60_000, incrementMs: 2_000,
  whiteMs: 60_000, blackMs: 1_000, lastMoveAt: now - 1_001,
}, "b", now), {
  whiteMs: 60_000, blackMs: -1, timedOut: true,
}, "a move arriving after the mover's clock reaches zero loses on time without increment");
assert.deepEqual(advanceClock({
  timeBase: 0, incrementMs: 2_000,
  whiteMs: 0, blackMs: 0, lastMoveAt: now - 1_500,
}, "w", now), {
  whiteMs: 0, blackMs: 0, timedOut: false,
}, "untimed moves leave both clock values unchanged");

console.log("Game lifecycle clock tests passed: clocks begin on activation, charge the first ply, apply increment after elapsed time, and reject late moves.");
