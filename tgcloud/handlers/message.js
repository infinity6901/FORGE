import { api } from 'sdk';
import { inspectBytes, formatBytes } from '../lib/inspect-file.js';
const MAX_DOWNLOAD_BYTES=20*1024*1024;
function getIncomingFile(m){
 if(m.document)return {...m.document,kind:'Document'};
 if(m.photo?.length){const p=m.photo[m.photo.length-1];return {...p,file_name:'telegram-photo.jpg',kind:'Photo'}}
 for(const key of ['audio','video','animation','voice','video_note','sticker'])if(m[key])return {...m[key],file_name:m[key].file_name||`${key}-upload`,kind:key};
 return null;
}
export default async function(message){
 const chatId=message.chat?.id;if(!chatId)return;
 const text=message.text?.trim();
 if(text==='/start'||text==='/help'){await api.sendMessage({chat_id:chatId,text:'🔨 Welcome to FORGE.\n\nSend a file and I will inspect its actual format, size and SHA-256 checksum. This is the Phase 0 prototype.\n\nNo files are intentionally stored.'});return}
 const incoming=getIncomingFile(message);
 if(!incoming){if(text)await api.sendMessage({chat_id:chatId,text:'Send a document, image, audio or video file to inspect it. Use /help for details.'});return}
 if(incoming.file_size!=null&&incoming.file_size>MAX_DOWNLOAD_BYTES){await api.sendMessage({chat_id:chatId,text:'This file exceeds the current Phase 0 download ceiling of 20 MiB. No download was attempted.'});return}
 await api.sendMessage({chat_id:chatId,text:'🔍 Inspecting your file…'});
 try{
  const bytes=await api.getFileContent(incoming.file_id);
  if(!(bytes instanceof Uint8Array))throw new Error('File API did not return Uint8Array data');
  if(bytes.byteLength>MAX_DOWNLOAD_BYTES)throw new Error('Downloaded file exceeds Phase 0 safety ceiling');
  const report=await inspectBytes(bytes,incoming.file_name||'');
  const safeName=(incoming.file_name||'Unnamed file').replace(/[\r\n\u0000-\u001f]/g,'').slice(0,160);
  const output=['🔨 FORGE | File inspection','',`Name: ${safeName}`,`Telegram type: ${incoming.kind}`,`Detected format: ${report.format.name}`,`MIME guess: ${report.format.mime}`,`Detection: ${report.format.confidence}`,`Size: ${formatBytes(report.size)} (${report.size.toLocaleString('en-US')} bytes)`,'','SHA-256:',report.sha256,'','Phase 0 prototype: inspection only. Processing engines are not enabled yet.'].join('\n');
  await api.sendMessage({chat_id:chatId,text:output});
 }catch(error){console.error('FORGE inspection failed',{message:String(error?.message||error)});await api.sendMessage({chat_id:chatId,text:'I could not inspect this file. It may be unsupported, unavailable or too large for the current runtime. No file contents were saved.'})}
}
