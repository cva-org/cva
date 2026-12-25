export const PASSWORD_MIN_BYTES = 8;
export const PASSWORD_MAX_BYTES = 72;

export const PASSWORD_TOO_SHORT_MESSAGE = `Password must be at least ${PASSWORD_MIN_BYTES} bytes`;
export const PASSWORD_TOO_LONG_MESSAGE = `Password must be at most ${PASSWORD_MAX_BYTES} bytes`;

/** The message of the first broken rule, or undefined. bcrypt counts bytes, not characters. */
export function passwordProblem(value: string): string | undefined {
  const bytes = utf8ByteLength(value);
  if (bytes < PASSWORD_MIN_BYTES) return PASSWORD_TOO_SHORT_MESSAGE;
  if (bytes > PASSWORD_MAX_BYTES) return PASSWORD_TOO_LONG_MESSAGE;
  return undefined;
}

// No TextEncoder here: this package has neither DOM nor Node types.
function utf8ByteLength(value: string): number {
  let bytes = 0;
  for (const char of value) {
    const point = char.codePointAt(0) ?? 0;
    bytes += point < 0x80 ? 1 : point < 0x800 ? 2 : point < 0x10000 ? 3 : 4;
  }
  return bytes;
}
