/** Six digits, from the CSPRNG. Long enough to say out loud, short enough to
 *  type on a phone; the length limitation is discussed in migration 0102. */
export function randomPin(): string {
  const bytes = new Uint32Array(1)
  crypto.getRandomValues(bytes)
  return String(bytes[0] % 1_000_000).padStart(6, '0')
}
