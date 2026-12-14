import assert from "node:assert/strict";
import {
  generateRecoveryCodes,
  normalizeRecoveryCode,
  normalizeUsername,
  RECOVERY_CODE_COUNT,
} from "../src/lib/auth-input";

assert.equal(normalizeUsername("  Alice_42  "), "alice_42");
assert.equal(normalizeUsername("Alice"), normalizeUsername("ALICE"), "ASCII usernames are case-insensitive");
assert.equal(normalizeUsername("JOSÉ"), normalizeUsername("josé"), "accented usernames are case-insensitive");
assert.equal(normalizeUsername("ＡＬＩＣＥ"), "alice", "compatibility characters normalize before case-folding");
assert.equal(normalizeUsername("JOSÉ"), "josé", "accented Latin usernames remain supported");
assert.equal(normalizeUsername("яник"), "яник", "Unicode letters remain supported");
assert.equal(normalizeUsername("𐐀𐐀𐐀"), "𐐨𐐨𐐨", "length is counted in Unicode code points");
assert.equal(normalizeUsername("𐐀𐐀"), null);
assert.equal(normalizeUsername("ab"), null);
assert.equal(normalizeUsername("alice name"), null);
assert.equal(normalizeUsername(".alice"), null);
assert.equal(normalizeUsername("alice."), null);
assert.equal(normalizeUsername("a".repeat(21)), null);

const codes = generateRecoveryCodes();
assert.equal(codes.length, RECOVERY_CODE_COUNT);
assert.equal(new Set(codes).size, RECOVERY_CODE_COUNT);
for (const code of codes) {
  assert.match(code, /^(?:[A-F0-9]{8}-){5}[A-F0-9]{8}$/);
  assert.equal(normalizeRecoveryCode(code), code.replace(/-/g, ""));
  assert.equal(normalizeRecoveryCode(code.toLowerCase()), code.replace(/-/g, ""));
}
assert.equal(normalizeRecoveryCode("not-a-recovery-code"), null);
assert.equal(normalizeRecoveryCode("A".repeat(47)), null);

console.log(`USERNAME AUTH INPUT OK · case-insensitive usernames · ${codes.length} unique 192-bit recovery codes`);
