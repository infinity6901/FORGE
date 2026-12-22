export const PROCESSING_LIMITS = Object.freeze({
  maxInputBytes: 20 * 1024 * 1024,
  maxOutputBytes: 45 * 1024 * 1024,
  maxTextInputBytes: 1 * 1024 * 1024,
  maxOperationIdLength: 80,
  maxFilenameLength: 160,
  maxProcessingMs: 25_000,
});

export function assertBytePayload(value, label = 'Payload', maximum = PROCESSING_LIMITS.maxInputBytes) {
  if (!(value instanceof Uint8Array)) throw new Error(`${label} must be a Uint8Array`);
  if (value.byteLength === 0) throw new Error(`${label} is empty`);
  if (value.byteLength > maximum) throw new Error(`${label} exceeds the configured size limit`);
  return value;
}

export function sanitizeFilename(value, fallback = 'forge-output.bin') {
  if (typeof value !== 'string') return fallback;
  const cleaned = value.normalize('NFKC')
    .replaceAll('/', '_')
    .replaceAll('\\', '_')
    .replace(/[\x00-\x1F\x7F]/g, '_')
    .trim();
  return (cleaned || fallback).slice(0, PROCESSING_LIMITS.maxFilenameLength);
}

export function assertOperationId(value) {
  if (typeof value !== 'string' || !/^[a-z0-9][a-z0-9._-]{0,79}$/i.test(value)) {
    throw new Error('Invalid operation identifier');
  }
  return value;
}
