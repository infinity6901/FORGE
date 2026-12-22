const SIGNATURES = [
  { name: 'PDF document', mime: 'application/pdf', test: bytes => starts(bytes, [0x25, 0x50, 0x44, 0x46, 0x2d]) },
  { name: 'PNG image', mime: 'image/png', test: bytes => starts(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]) },
  { name: 'JPEG image', mime: 'image/jpeg', test: bytes => starts(bytes, [0xff, 0xd8, 0xff]) },
  { name: 'GIF image', mime: 'image/gif', test: bytes => ascii(bytes, 0, 3) === 'GIF' },
  { name: 'ZIP archive', mime: 'application/zip', test: bytes => starts(bytes, [0x50, 0x4b, 0x03, 0x04]) || starts(bytes, [0x50, 0x4b, 0x05, 0x06]) || starts(bytes, [0x50, 0x4b, 0x07, 0x08]) },
  { name: 'GZIP archive', mime: 'application/gzip', test: bytes => starts(bytes, [0x1f, 0x8b]) },
  { name: 'WAV audio', mime: 'audio/wav', test: bytes => ascii(bytes, 0, 4) === 'RIFF' && ascii(bytes, 8, 4) === 'WAVE' },
  { name: 'MP3 audio', mime: 'audio/mpeg', test: bytes => ascii(bytes, 0, 3) === 'ID3' || (bytes.length > 1 && bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0) },
  { name: 'MP4 media', mime: 'video/mp4', test: bytes => ascii(bytes, 4, 4) === 'ftyp' },
  { name: 'WebP image', mime: 'image/webp', test: bytes => ascii(bytes, 0, 4) === 'RIFF' && ascii(bytes, 8, 4) === 'WEBP' },
];

function starts(bytes, signature) {
  return bytes.length >= signature.length && signature.every((value, index) => bytes[index] === value);
}

function ascii(bytes, offset, length) {
  return bytes.length < offset + length ? '' : String.fromCodePoint(...bytes.subarray(offset, offset + length));
}

function detectText(bytes) {
  const sample = bytes.subarray(0, Math.min(bytes.length, 4096));
  return sample.every(value => value === 9 || value === 10 || value === 13 || value >= 32);
}

export function detectFormat(bytes, filename = '') {
  const match = SIGNATURES.find(signature => signature.test(bytes));
  if (match) return { ...match, confidence: 'signature' };
  const extension = filename.includes('.') ? filename.split('.').pop().toLowerCase() : '';
  if (!bytes.length) return { name: 'Empty file', mime: 'application/octet-stream', confidence: 'none' };
  if (bytes.length >= 4 && bytes[0] === 0x7f && ascii(bytes, 1, 3) === 'ELF') {
    return { name: 'ELF executable', mime: 'application/x-elf', confidence: 'signature' };
  }
  if (detectText(bytes)) return { name: 'Text-like data', mime: 'text/plain', confidence: 'heuristic' };
  return {
    name: extension ? `Unknown binary (.${extension})` : 'Unknown binary',
    mime: 'application/octet-stream', confidence: 'unknown',
  };
}

export async function sha256Hex(bytes) {
  if (!globalThis.crypto?.subtle) throw new Error('Web Crypto SHA-256 is unavailable');
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), value => value.toString(16).padStart(2, '0')).join('');
}

export function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  const units = ['KB', 'MB', 'GB'];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit++;
  }
  return `${value.toFixed(2)} ${units[unit]}`;
}

export async function inspectBytes(bytes, filename = '') {
  return { size: bytes.byteLength, format: detectFormat(bytes, filename), sha256: await sha256Hex(bytes) };
}
