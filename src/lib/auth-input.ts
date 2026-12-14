export const RECOVERY_CODE_COUNT = 10;
const USERNAME_PATTERN = /^[\p{L}\p{N}][\p{L}\p{N}_.-]{1,18}[\p{L}\p{N}]$/u;
const RECOVERY_CODE_PATTERN = /^[A-F0-9]{48}$/;

/** Canonical Unicode-letter/digit username; normalization is shared by the UI and Edge API. */
export function normalizeUsername(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const username = value.normalize("NFKC").trim().toLowerCase();
  const characterCount = Array.from(username).length;
  return characterCount >= 3 && characterCount <= 20 && USERNAME_PATTERN.test(username)
    ? username
    : null;
}

/** Recovery codes contain 192 random bits, displayed as six groups of eight hex digits. */
export function normalizeRecoveryCode(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const code = value.toUpperCase().replace(/[\s-]/g, "");
  return RECOVERY_CODE_PATTERN.test(code) ? code : null;
}

export function generateRecoveryCodes(count = RECOVERY_CODE_COUNT): string[] {
  if (!Number.isInteger(count) || count < 1 || count > 20) {
    throw new Error("Recovery-code count must be between 1 and 20.");
  }
  if (!globalThis.crypto?.getRandomValues) {
    throw new Error("Secure random number generation is unavailable in this browser.");
  }

  const codes = new Set<string>();
  while (codes.size < count) {
    const bytes = globalThis.crypto.getRandomValues(new Uint8Array(24));
    const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("").toUpperCase();
    codes.add(hex.match(/.{8}/g)!.join("-"));
  }
  return [...codes];
}
