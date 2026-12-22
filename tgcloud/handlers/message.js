import { api } from 'sdk';
import { inspectBytes, formatBytes } from '../lib/inspect-file.js';
import { executeOperation } from '../lib/operation-registry.js';
const MAX_DOWNLOAD_BYTES = 20 * 1024 * 1024;

function getIncomingFile(m) {
  if (m.document) return { ...m.document, kind: 'Document' };
  if (m.photo?.length) return { ...m.photo[m.photo.length - 1], file_name: 'telegram-photo.jpg', kind: 'Photo' };
  for (const key of ['audio', 'video', 'animation', 'voice', 'video_note', 'sticker']) {
    if (m[key]) return { ...m[key], file_name: m[key].file_name || `${key}-upload`, kind: key };
  }
  return null;
}

function parseCommand(text) {
  const match = text.match(/^\/(json|jsonmin|b64encode|b64decode|urlencode|urldecode|sha256|csv)(?:@\w+)?(?:\s+([\s\S]*))?$/i);
  if (!match) return null;
  const ids = { json: 'json.pretty', jsonmin: 'json.minify', b64encode: 'base64.encode', b64decode: 'base64.decode', urlencode: 'url.encode', urldecode: 'url.decode', sha256: 'sha256', csv: 'csv.summary' };
  return { id: ids[match[1].toLowerCase()], input: match[2] || '' };
}

export default async function (message) {
  const chatId = message.chat?.id;
  if (!chatId) return;
  const text = (message.text || message.caption || '').trim();

  if (text === '/start' || text === '/help') {
    await api.sendMessage({ chat_id: chatId, text: '🔨 FORGE | Phase 1\n\nFile inspection: send any supported file.\n\nText/data commands:\n/json {"key":1}  Pretty JSON\n/jsonmin {"key":1}  Minify JSON\n/b64encode text  Encode Base64\n/b64decode BASE64  Decode Base64 UTF-8\n/urlencode text  URL encode\n/urldecode text  URL decode\n/sha256 text  SHA-256\n/csv  Paste CSV after the command for a row/column summary\n\nText commands accept inline input. Keep input under 1 MiB. This prototype does not yet edit uploaded files.' });
    return;
  }

  const command = parseCommand(text);
  if (command && command.input) {
    try {
      const result = await executeOperation(command.id, command.input);
      const output = result.text.length > 3800 ? result.text.slice(0, 3800) + '\n…output truncated' : result.text;
      await api.sendMessage({ chat_id: chatId, text: output });
    } catch (error) {
      await api.sendMessage({ chat_id: chatId, text: `Could not run that operation: ${String(error?.message || error).slice(0, 300)}` });
    }
    return;
  }

  const incoming = getIncomingFile(message);
  if (!incoming) {
    if (command) await api.sendMessage({ chat_id: chatId, text: 'Add the input after the command, for example: /json {"name":"FORGE"}' });
    else if (text) await api.sendMessage({ chat_id: chatId, text: 'Send a file to inspect it, or use /help for text/data commands.' });
    return;
  }

  if (incoming.file_size != null && incoming.file_size > MAX_DOWNLOAD_BYTES) {
    await api.sendMessage({ chat_id: chatId, text: 'This file exceeds the current Phase 0 download ceiling of 20 MiB. No download was attempted.' });
    return;
  }

  await api.sendMessage({ chat_id: chatId, text: '🔍 Inspecting your file…' });
  try {
    const bytes = await api.getFileContent(incoming.file_id);
    if (!(bytes instanceof Uint8Array)) throw new Error('File API did not return Uint8Array data');
    if (bytes.byteLength > MAX_DOWNLOAD_BYTES) throw new Error('Downloaded file exceeds the safety ceiling');
    const report = await inspectBytes(bytes, incoming.file_name || '');
    const safeName = (incoming.file_name || 'Unnamed file').replace(/[\r\n\u0000-\u001f]/g, '').slice(0, 160);
    const output = ['🔨 FORGE | File inspection', '', `Name: ${safeName}`, `Telegram type: ${incoming.kind}`, `Detected format: ${report.format.name}`, `MIME guess: ${report.format.mime}`, `Detection: ${report.format.confidence}`, `Size: ${formatBytes(report.size)} (${report.size.toLocaleString('en-US')} bytes)`, '', 'SHA-256:', report.sha256, '', 'Phase 1: text/data commands are available. File transformation engines are still being validated.'].join('\n');
    await api.sendMessage({ chat_id: chatId, text: output });
  } catch (error) {
    console.error('FORGE inspection failed', { message: String(error?.message || error) });
    await api.sendMessage({ chat_id: chatId, text: 'I could not inspect this file. It may be unsupported, unavailable or too large for the current runtime. No file contents were saved.' });
  }
}
