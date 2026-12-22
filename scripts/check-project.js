import { readdir, readFile, stat } from 'node:fs/promises';
import { extname, join, relative } from 'node:path';
const required=['tgcloud/handlers/message.js','tgcloud/lib/inspect-file.js','tgcloud/schema.js','tgcloud.jsonc','package.json','.github/workflows/ci.yml','.github/workflows/deploy.yml'];
for(const path of required){try{await stat(path)}catch{throw new Error(`Required project file missing: ${path}`)}}
async function walk(dir){for(const entry of await readdir(dir,{withFileTypes:true})){const path=join(dir,entry.name);if(entry.isDirectory())await walk(path);else if(extname(path)==='.js'){const source=await readFile(path,'utf8');if(!source.trim())throw new Error(`Empty JavaScript module: ${relative('.',path)}`);if(path.startsWith('tgcloud/')){const area=relative('tgcloud',path).split(/[\\/]/)[0];if(!['schema.js','handlers','endpoints','tasks','lib'].includes(area))throw new Error(`Undeployable JavaScript location: ${path}`);if(['handlers','endpoints','tasks'].includes(area)&&path.split(/[\\/]/).length!==3)throw new Error(`${area}/ must remain flat: ${path}`)}}}}
await walk('tgcloud');console.log('Project structure checks passed.');
