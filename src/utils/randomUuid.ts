/** A random UUID (version 4) from the platform's secure source; never Math.random. Shared by the capture session and the submission queue. */
type RandomBytes = (bytes: Uint8Array) => unknown;

export function randomUuid(fill?: RandomBytes): string {
  const bytes = new Uint8Array(16);
  const source = (globalThis as { crypto?: { getRandomValues?: RandomBytes } }).crypto;
  if (fill) {
    fill(bytes);
  } else if (source?.getRandomValues) {
    source.getRandomValues(bytes);
  } else {
    throw new Error('A secure random source is not available.');
  }
  bytes[6] = (bytes[6] % 16) + 64;
  bytes[8] = (bytes[8] % 64) + 128;
  const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
