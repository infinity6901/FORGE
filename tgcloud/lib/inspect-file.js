const SIGNATURES = [
  { name:'PDF document', mime:'application/pdf', test:b=>starts(b,[0x25,0x50,0x44,0x46,0x2d]) },
  { name:'PNG image', mime:'image/png', test:b=>starts(b,[0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a]) },
  { name:'JPEG image', mime:'image/jpeg', test:b=>starts(b,[0xff,0xd8,0xff]) },
  { name:'GIF image', mime:'image/gif', test:b=>ascii(b,0,3)==='GIF' },
  { name:'ZIP archive', mime:'application/zip', test:b=>starts(b,[0x50,0x4b,0x03,0x04])||starts(b,[0x50,0x4b,0x05,0x06])||starts(b,[0x50,0x4b,0x07,0x08]) },
  { name:'GZIP archive', mime:'application/gzip', test:b=>starts(b,[0x1f,0x8b]) },
  { name:'WAV audio', mime:'audio/wav', test:b=>ascii(b,0,4)==='RIFF'&&ascii(b,8,4)==='WAVE' },
  { name:'MP3 audio', mime:'audio/mpeg', test:b=>ascii(b,0,3)==='ID3'||(b.length>1&&b[0]===0xff&&(b[1]&0xe0)===0xe0) },
  { name:'MP4 media', mime:'video/mp4', test:b=>ascii(b,4,4)==='ftyp' },
  { name:'WebP image', mime:'image/webp', test:b=>ascii(b,0,4)==='RIFF'&&ascii(b,8,4)==='WEBP' },
];
function starts(b,s){return b.length>=s.length&&s.every((v,i)=>b[i]===v)}
function ascii(b,o,n){return b.length<o+n?'':String.fromCharCode(...b.subarray(o,o+n))}
export function detectFormat(bytes,filename=''){
 const match=SIGNATURES.find(x=>x.test(bytes)); if(match)return {...match,confidence:'signature'};
 const ext=filename.includes('.')?filename.split('.').pop().toLowerCase():'';
 if(!bytes.length)return {name:'Empty file',mime:'application/octet-stream',confidence:'none'};
 if(bytes.length>=4&&bytes[0]===0x7f&&ascii(bytes,1,3)==='ELF')return {name:'ELF executable',mime:'application/x-elf',confidence:'signature'};
 const sample=bytes.subarray(0,Math.min(bytes.length,4096));
 if(sample.every(b=>b===9||b===10||b===13||b>=32))return {name:'Text-like data',mime:'text/plain',confidence:'heuristic'};
 return {name:ext?`Unknown binary (.${ext})`:'Unknown binary',mime:'application/octet-stream',confidence:'unknown'};
}
export async function sha256Hex(bytes){if(!globalThis.crypto?.subtle)throw new Error('Web Crypto SHA-256 is unavailable');const d=await crypto.subtle.digest('SHA-256',bytes);return Array.from(new Uint8Array(d),b=>b.toString(16).padStart(2,'0')).join('')}
export function formatBytes(bytes){if(bytes<1024)return `${bytes} B`;const units=['KB','MB','GB'];let value=bytes/1024,unit=0;while(value>=1024&&unit<units.length-1){value/=1024;unit++}return `${value.toFixed(2)} ${units[unit]}`}
export async function inspectBytes(bytes,filename=''){return {size:bytes.byteLength,format:detectFormat(bytes,filename),sha256:await sha256Hex(bytes)}}
