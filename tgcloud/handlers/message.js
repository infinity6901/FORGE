import { api, InputFile } from 'sdk';
import { transformJsonFile, transformTabularFile, transformJsonlFile } from '../lib/file-operations.js';
import { inspectBytes, formatBytes } from '../lib/inspect-file.js';
import { executeOperation } from '../lib/operation-registry.js';

const MAX_DOWNLOAD_BYTES = 20 * 1024 * 1024;
const COMMANDS = Object.freeze({
  json: 'json.pretty', jsonmin: 'json.minify', b64encode: 'base64.encode',
  b64decode: 'base64.decode', urlencode: 'url.encode', urldecode: 'url.decode',
  sha256: 'sha256', csv: 'csv.summary',
  jsonprettyfile: 'json.file.pretty', jsonminfile: 'json.file.minify',
  csvtojson: 'csv.file.tojson', jsontocsv: 'json.file.tocsv', jsonltojson: 'jsonl.file.tojson', jsontojsonl: 'json.file.tojsonl',
});

function getIncomingFile(message) {
  if (message.document) return { ...message.document, kind: 'Document' };
  if (message.photo?.length) {
    return { ...message.photo[message.photo.length - 1], file_name: 'telegram-photo.jpg', kind: 'Photo' };
  }
  for (const key of ['audio', 'video', 'animation', 'voice', 'video_note', 'sticker']) {
    if (message[key]) return { ...message[key], file_name: message[key].file_name || key + '-upload', kind: key };
  }
  return null;
}

function parseCommand(value) {
  const separator = value.search(/\s/);
  const token = separator < 0 ? value : value.slice(0, separator);
  if (!/^\/[a-z]+(?:@\w+)?$/i.test(token)) return null;
  const commandName = token.slice(1).split('@')[0].toLowerCase();
  const id = COMMANDS[commandName];
  return id ? { id, input: separator < 0 ? '' : value.slice(separator).trimStart() } : null;
}

async function sendHelp(chatId) {
  await api.sendMessage({ chat_id: chatId, text: '🔨 FORGE | Phase 1

File inspection: send any supported file.

Text/data commands:
/json {"key":1}  Pretty JSON
/jsonmin {"key":1}  Minify JSON
/b64encode text  Encode Base64
/b64decode BASE64  Decode Base64 UTF-8
/urlencode text  URL encode
/urldecode text  URL decode
/sha256 text  SHA-256
/csv  Paste CSV after the command for a row/column summary

Text commands accept inline input. Keep input under 1 MiB. JSON file commands: attach a .json file with caption /jsonprettyfile or /jsonminfile. JSON files are limited to 1 MiB. Attach a CSV file with /csvtojson or a JSON array of objects with /jsontocsv. Use /jsonltojson for JSONL-to-JSON or /jsontojsonl for JSON-array-to-JSONL conversion.' });
}

async function handleTextCommand(chatId, command) {
  if (!command.input) {
    await api.sendMessage({ chat_id: chatId, text: 'Add the input after the command, for example: /json {"name":"FORGE"}' });
    return;
  }
  try {
    const result = await executeOperation(command.id, command.input);
    const output = result.text.length > 3800 ? result.text.slice(0, 3800) + '
…output truncated' : result.text;
    await api.sendMessage({ chat_id: chatId, text: output });
  } catch (error) {
    await api.sendMessage({ chat_id: chatId, text: 'Could not run that operation: ' + String(error?.message || error).slice(0, 300) });
  }
}

async function handleFile(chatId, incoming, fileOperation = null) {
  if (incoming.file_size != null && incoming.file_size > MAX_DOWNLOAD_BYTES) {
    await api.sendMessage({ chat_id: chatId, text: 'This file exceeds the current Phase 0 download ceiling of 20 MiB. No download was attempted.' });
    return;
  }
  await api.sendMessage({ chat_id: chatId, text: '🔍 Inspecting your file…' });
  try {
    const bytes = await api.getFileContent(incoming.file_id);
    if (!(bytes instanceof Uint8Array) || bytes.byteLength > MAX_DOWNLOAD_BYTES) {
      throw new Error('Downloaded file is not a supported byte payload or exceeds the safety ceiling');
    }
    if (fileOperation) {
      const transformed = fileOperation.startsWith('jsonl.file.')\n        ? transformJsonlFile(bytes, fileOperation, incoming.file_name || 'upload.jsonl')\n        : fileOperation.startsWith('json.file.')\n          ? transformJsonFile(bytes, fileOperation, incoming.file_name || 'upload.json')\n          : transformTabularFile(bytes, fileOperation, incoming.file_name || 'upload');
      await api.sendDocument({
        chat_id: chatId,
        document: new InputFile(transformed.bytes, transformed.filename, { type: transformed.mimeType }),
        caption: ({
          'json.file.pretty': '✅ JSON formatted.',
          'json.file.minify': '✅ JSON minified.',
          'csv.file.tojson': '✅ CSV converted to JSON.',
          'json.file.tocsv': '✅ JSON converted to CSV.',
          'jsonl.file.tojson': '✅ JSONL converted to JSON.',
          'json.file.tojsonl': '✅ JSON converted to JSONL.',
        })[fileOperation],
      });
      return;
    }
    const report = await inspectBytes(bytes, incoming.file_name || '');
    const safeName = (incoming.file_name || 'Unnamed file').replace(/[\x00-\x1F]/g, '').slice(0, 160);
    const output = [
      '🔨 FORGE | File inspection', '',
      'Name: ' + safeName, 'Telegram type: ' + incoming.kind,
      'Detected format: ' + report.format.name, 'MIME guess: ' + report.format.mime,
      'Detection: ' + report.format.confidence,
      'Size: ' + formatBytes(report.size) + ' (' + report.size.toLocaleString('en-US') + ' bytes)',
      '', 'SHA-256:', report.sha256, '',
      'Phase 1: text/data commands are available. File transformation engines are still being validated.',
    ].join('
');
    await api.sendMessage({ chat_id: chatId, text: output });
  } catch (error) {
    console.error('FORGE inspection failed', { message: String(error?.message || error) });
    await api.sendMessage({ chat_id: chatId, text: 'I could not inspect this file. It may be unsupported, unavailable or too large for the current runtime. No file contents were saved.' });
  }
}

export default async function onMessage(message) {
  const chatId = message.chat?.id;
  if (!chatId) return;
  const text = (message.text || message.caption || '').trim();
  if (text === '/start' || text === '/help') return sendHelp(chatId);
  const command = parseCommand(text);
  const incoming = getIncomingFile(message);
  if (command && (command.id.startsWith('json.file.') || command.id === 'csv.file.tojson' || command.id === 'json.file.tocsv' || command.id.startsWith('jsonl.file.'))) {
    if (!incoming) {
      await api.sendMessage({ chat_id: chatId, text: 'Attach a JSON file and put the command in its caption.' });
      return;
    }
    return handleFile(chatId, incoming, command.id);
  }
  if (command) return handleTextCommand(chatId, command);
  if (incoming) return handleFile(chatId, incoming);
  if (text) await api.sendMessage({ chat_id: chatId, text: 'Send a file to inspect it, or use /help for text/data commands.' });
}
