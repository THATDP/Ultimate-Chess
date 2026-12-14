import assert from "node:assert/strict";
import { canAccessGame, newGameCode } from "../src/lib/game-access";

const targetedPrivateGame = {
  isPublic: false,
  creatorId: 10,
  whiteId: 10,
  blackId: null,
  inviteeId: 20,
};
assert.equal(canAccessGame(targetedPrivateGame, 10), true);
assert.equal(canAccessGame(targetedPrivateGame, 20), true);
assert.equal(canAccessGame(targetedPrivateGame, 30), false);
assert.equal(canAccessGame(targetedPrivateGame, null), false);

const unlistedLinkGame = { ...targetedPrivateGame, inviteeId: null };
assert.equal(canAccessGame(unlistedLinkGame, 30), true, "unlisted non-targeted rooms use the secret room code as a bearer link");
assert.equal(canAccessGame({ ...targetedPrivateGame, isPublic: true }, null), true);

const codes = Array.from({ length: 5000 }, newGameCode);
assert.ok(codes.every((code) => /^[A-F0-9]{32}$/.test(code)), "room codes are 128-bit uppercase hex values");
assert.equal(new Set(codes).size, codes.length, "random room codes are unique in the test sample");

console.log("GAME ACCESS OK · targeted private invite guard · 5,000 random 128-bit room codes");
