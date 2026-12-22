const encoder = new TextEncoder();

function csvRows(input) {
  const rows = [];
  let row = [], field = '', quoted = false;
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (quoted) {
      if (ch === '"' && input[i + 1] === '"') { field += '"'; i++; }
      else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"' && field.length === 0) quoted = true;
    else if (ch === ',') { row.push(field); field = ''; }
    else if (ch === '\n') { row.push(field.replace(/\r$/, '')); rows.push(row); row = []; field = ''; }
    else field += ch;
  }
  if (quoted) throw new Error('CSV contains an unterminated quoted field');
  if (field.length || row.length) { row.push(field.replace(/\r$/, '')); rows.push(row); }
  return rows;
}

export async function runDataOperation(id, input) {
  switch (id) {
    case 'json.pretty': return { text: JSON.stringify(JSON.parse(input), null, 2), mime: 'application/json' };
    case 'json.minify': return { text: JSON.stringify(JSON.parse(input)), mime: 'application/json' };
    case 'base64.encode': return { text: encodeBase64(encoder.encode(input)), mime: 'text/plain' };
    case 'base64.decode': return { text: decodeBase64(input), mime: 'text/plain' };
    case 'url.encode': return { text: encodeURIComponent(input), mime: 'text/plain' };
    case 'url.decode':
      try { return { text: decodeURIComponent(input), mime: 'text/plain' }; }
      catch { throw new Error('Input is not valid URL-encoded text'); }
    case 'sha256': return { text: await hash(input), mime: 'text/plain' };
    case 'csv.summary': {
      const rows = csvRows(input);
      if (!rows.length) throw new Error('CSV is empty');
      const width = rows[0].length;
      if (rows.some(row => row.length !== width)) throw new Error('CSV rows have inconsistent column counts');
      return { text: `Rows (excluding header): ${Math.max(0, rows.length - 1)}\nColumns: ${width}\nHeaders: ${rows[0].join(', ')}`, mime: 'text/plain' };
    }
    default: throw new Error('Unsupported operation');
  }
}

function encodeBase64(bytes) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  let output = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i], hasB = i + 1 < bytes.length, hasC = i + 2 < bytes.length;
    const b = hasB ? bytes[i + 1] : 0, c = hasC ? bytes[i + 2] : 0;
    output += alphabet[a >> 2] + alphabet[((a & 3) << 4) | (b >> 4)] +
      (hasB ? alphabet[((b & 15) << 2) | (c >> 6)] : '=') +
      (hasC ? alphabet[c & 63] : '=');
  }
  return output;
}

function decodeBase64(value) {
  const clean = value.replace(/\s/g, '');
  if (!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(clean)) {
    throw new Error('Input is not valid Base64');
  }
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const bytes = [];
  for (let i = 0; i < clean.length; i += 4) {
    const a = alphabet.indexOf(clean[i]), b = alphabet.indexOf(clean[i + 1]);
    const c = clean[i + 2] === '=' ? 0 : alphabet.indexOf(clean[i + 2]);
    const d = clean[i + 3] === '=' ? 0 : alphabet.indexOf(clean[i + 3]);
    bytes.push((a << 2) | (b >> 4));
    if (clean[i + 2] !== '=') bytes.push(((b & 15) << 4) | (c >> 2));
    if (clean[i + 3] !== '=') bytes.push(((c & 3) << 6) | d);
  }
  try { return new TextDecoder('utf-8', { fatal: true }).decode(new Uint8Array(bytes)); }
  catch { throw new Error('Base64 data is not valid UTF-8 text'); }
}

async function hash(value) {
  if (!globalThis.crypto?.subtle) throw new Error('Web Crypto SHA-256 is unavailable');
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(value));
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
}
