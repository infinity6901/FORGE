import { readdir, readFile, stat } from 'node:fs/promises';
import { extname, join, relative } from 'node:path';

const REQUIRED_FILES = [
  'tgcloud/handlers/message.js', 'tgcloud/lib/inspect-file.js',
  'tgcloud/schema.js', 'tgcloud.jsonc', 'package.json',
  'package-lock.json', '.github/workflows/ci.yml', '.github/workflows/deploy.yml',
];

async function assertRequiredFiles() {
  for (const path of REQUIRED_FILES) {
    try { await stat(path); }
    catch { throw new Error(`Required project file missing: ${path}`); }
  }
}

function validateDeploymentPath(path) {
  const parts = relative('tgcloud', path).split(/[\\/]/);
  const area = parts[0];
  if (!['schema.js', 'handlers', 'endpoints', 'tasks', 'lib'].includes(area)) {
    throw new Error(`Undeployable JavaScript location: ${path}`);
  }
  if (['handlers', 'endpoints', 'tasks'].includes(area) && parts.length !== 2) {
    throw new Error(`${area}/ must remain flat: ${path}`);
  }
}

async function inspectJavaScript(path) {
  const source = await readFile(path, 'utf8');
  if (!source.trim()) throw new Error(`Empty JavaScript module: ${relative('.', path)}`);
  if (path.startsWith('tgcloud/')) validateDeploymentPath(path);
}

async function walkDirectory(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  for (const entry of entries) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) await walkDirectory(path);
    else if (extname(path) === '.js') await inspectJavaScript(path);
  }
}

await assertRequiredFiles();
await walkDirectory('tgcloud');
console.log('Project structure checks passed.');
