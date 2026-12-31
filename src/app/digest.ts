const known = new WeakMap<Uint8Array, Promise<string>>();

/** Tells contents apart. Worked out once for bytes that stay the same object from save to save. */
export function digest(bytes: Uint8Array): Promise<string> {
  const before = known.get(bytes);
  if (before !== undefined) return before;
  const made = crypto.subtle
    .digest('SHA-256', new Uint8Array(bytes))
    .then((hash) =>
      Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, '0')).join(''),
    );
  known.set(bytes, made);
  return made;
}
