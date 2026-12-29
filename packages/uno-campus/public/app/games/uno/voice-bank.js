import { VOICE_LINES } from './voice-lines.js';

const HEADER=44,HZ=24000;
const files={zh:'voice-zh.wav',en:'voice-en.wav',classic:'calls.wav'};

export function voicePreset(id) {
  return typeof id==='string'&&Object.hasOwn(files,id)?id:'zh';
}

// The first 20 clips are complete short calls. The number and colour clips
// come after them. Retain a small amount of the silence following the last cue.
export function introBytes(id) {
  const groups=Object.entries(VOICE_LINES[id]||{}).filter(([k])=>!/^[红黄绿蓝]/.test(k));
  if(!groups.length)return 0;
  const end=Math.max(...groups.flatMap(([,clips])=>clips.map(([a,d])=>a+d)));
  return HEADER+2*Math.ceil((end+.019)*HZ);
}
function partialWave(bytes,size) {
  if(bytes.byteLength!==size||size<=HEADER)return false;
  const v=new DataView(bytes);
  // Only rewrite our own generated PCM16 mono 24 kHz format. A different
  // encoder or a proxy changing the prefix falls back to a complete read.
  if(v.getUint32(0)!==0x52494646||v.getUint32(8)!==0x57415645||
     v.getUint32(12)!==0x666d7420||v.getUint32(16,true)!==16||
     v.getUint16(20,true)!==1||v.getUint16(22,true)!==1||
     v.getUint32(24,true)!==HZ||v.getUint16(34,true)!==16||
     v.getUint32(36)!==0x64617461)return false;
  v.setUint32(4,size-8,true);
  v.setUint32(40,size-HEADER,true);
  return true;
}

// The offline build contains only data URLs. A web table installs the platform transport at boot.
let download;
export function setVoiceTransport(request) { download=request; }
async function readVoice(path,options) {
  if(download)return download(path,options);
  const response=await fetch(path,options);
  if(!response.ok)throw new Error('audio');
  return response.arrayBuffer();
}

export async function voiceBank(id,short,signal) {
  const file=files[voicePreset(id)];
  if(globalThis.UNO_AUDIO_PENDING)await globalThis.UNO_AUDIO_PENDING;
  const embedded=globalThis.UNO_LOCAL_FILES?.[file];
  const path=embedded||'/assets/uno/'+file;
  const size=short&&!embedded&&introBytes(id);
  if(size) {
    try{
      const bytes=await readVoice(path,{signal,headers:{Range:'bytes=0-'+(size-1)}});
      if(bytes.byteLength>size||partialWave(bytes,size))return bytes;
    }catch(err){if(signal?.aborted||err?.name==='TimeoutError')throw err;}
  }
  if(signal?.aborted)throw new Error('cancelled');
  return readVoice(path,{signal});
}
