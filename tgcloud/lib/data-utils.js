const encoder = new TextEncoder();

function appendCsvField(row, field) {
  row.push(field);
}

function parseCsv(input) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  for (let index = 0; index < input.length; index++) {
    const character = input[index];
    if (quoted) {
      if (character === '"' && input[index + 1] === '"') {
        field += '"';
        index++;
      } else if (character === '"') {
        quoted = false;
      } else {
        field += character;
      }
      continue;
    }
    if (character === '"' && field.length === 0) quoted = true;
    else if (character === ',') {
      appendCsvField(row, field);
      field = '';
    } else if (character === '\n') {
      appendCsvField(row, field.replace(/\r$/, ''));
      rows.push(row);
      row = [];
      field = '';
    } else field += character;
  }
  if (quoted) throw new Error('CSV contains an unterminated quoted field');
  if (field.length || row.length) {
    appendCsvField(row, field.replace(/\r$/, ''));
    rows.push(row);
  }
  return rows;
}

function summarizeCsv(input) {
  const rows = parseCsv(input);
  if (!rows.length) throw new Error('CSV is empty');
  const columns = rows[0].length;
  if (rows.some(row => row.length !== columns)) {
    throw new Error('CSV rows have inconsistent column counts');
  }
  return {
    text: `Rows (excluding header): ${Math.max(0, rows.length - 1)}\nColumns: ${columns}\nHeaders: ${rows[0].join(', ')}`,
    mime: 'text/plain',
  };
}

function encodeBase64(bytes) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  let output = '';
  for (let index = 0; index < bytes.length; index += 3) {
    const first = bytes[index];
    const hasSecond = index + 1 < bytes.length;
    const hasThird = index + 2 < bytes.length;
    const second = hasSecond ? bytes[index + 1] : 0;
    const third = hasThird ? bytes[index + 2] : 0;
    output += alphabet[first >> 2] + alphabet[((first & 3) << 4) | (second >> 4)] +
      (hasSecond ? alphabet[((second & 15) << 2) | (third >> 6)] : '=') +
      (hasThird ? alphabet[third & 63] : '=');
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
  for (let index = 0; index < clean.length; index += 4) {
    const first = alphabet.indexOf(clean[index]);
    const second = alphabet.indexOf(clean[index + 1]);
    const third = clean[index + 2] === '=' ? 0 : alphabet.indexOf(clean[index + 2]);
    const fourth = clean[index + 3] === '=' ? 0 : alphabet.indexOf(clean[index + 3]);
    bytes.push((first << 2) | (second >> 4));
    if (clean[index + 2] !== '=') bytes.push(((second & 15) << 4) | (third >> 2));
    if (clean[index + 3] !== '=') bytes.push(((third & 3) << 6) | fourth);
  }
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(new Uint8Array(bytes));
  } catch {
    throw new Error('Base64 data is not valid UTF-8 text');
  }
}

async function hash(value) {
  if (!globalThis.crypto?.subtle) throw new Error('Web Crypto SHA-256 is unavailable');
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(value));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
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
    case 'csv.summary': return summarizeCsv(input);
    default: throw new Error('Unsupported operation');
  }
}
