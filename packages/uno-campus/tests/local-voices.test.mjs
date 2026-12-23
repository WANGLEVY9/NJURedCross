import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {VOICE_LINES} from '../public/app/games/uno/voice-lines.js';
import {FOLEY} from '../public/app/games/uno/foley-bank.js';
import {CLIPS} from '../public/app/games/uno/clips.js';
import {TableFoley} from '../public/app/games/uno/foley.js';
import {UnoAnnouncer,cardSpeech} from '../public/app/games/uno/announce.js';
import {createDeck} from '../public/app/games/uno/engine.js';

function verify(file,entries){
  const wav=readFileSync(new URL('../public/assets/uno/'+file,import.meta.url));
  assert.equal(wav.toString('ascii',0,4),'RIFF');
  assert.equal(wav.toString('ascii',8,12),'WAVE');
  assert.equal(wav.readUInt16LE(20),1);
  assert.equal(wav.readUInt16LE(22),1);
  const hz=wav.readUInt32LE(24);
  assert.equal(hz,24000);
  assert.equal(wav.readUInt16LE(34),16);
  let off=12;
  while(off<wav.length-8&&wav.toString('ascii',off,off+4)!=='data'){
    const len=wav.readUInt32LE(off+4);
    off+=8+len+(len%2);
  }
  assert.ok(off<wav.length-8);
  const samples=wav.readUInt32LE(off+4)/2;
  let last=0;
  for(const [offset,duration,text] of entries.sort(([a],[b])=>a-b)){
    const begin=Math.round(offset*hz),end=begin+Math.round(duration*hz);
    assert.ok(begin>=last+hz*.017 && end<=samples&&end>begin, JSON.stringify({file,offset,duration,last}));
    let peak=0,power=0;
    for(let k=begin;k<end;k++){
      const x=wav.readInt16LE(off+8+2*k)/32768;
      peak=Math.max(peak,Math.abs(x));
      power+=x*x;
    }
    assert.ok(peak>.025&&peak<1);
    if(text){
      assert.ok(text.trim().length>0&&duration<1.5);
      const rms=Math.sqrt(power/(end-begin));
      assert.ok(rms>.059&&rms<.129,text+' '+rms);
      assert.ok(peak<.83);
      for(const k of [begin,end-1])assert.ok(Math.abs(wav.readInt16LE(off+8+2*k))<2);
    }
    last=end;
  }
  return {samples,sha:createHash('sha256').update(wav).digest('hex')};
}

test('中英双语覆盖全套牌、质疑、剩一张和胜负，时码与 WAV 对应且不串音',()=>{
  const meta=JSON.parse(readFileSync(new URL('../tools/voice/banks.json',import.meta.url),'utf8'));
  for(const language of ['zh','en']){
    const lines=VOICE_LINES[language];
    const keys=new Set(Object.keys(lines));
    assert.equal(keys.size,64);
    for (const k of [...Object.keys(CLIPS),...createDeck().map(cardSpeech),'反转','加二','禁止','质疑成功','质疑失败'])assert.ok(keys.has(k),k);
    for(const k of ['反转','禁止','加二','加四','变色','还剩一张','乌诺','你赢了']){
      assert.equal(lines[k].length,2);
      assert.notEqual(lines[k][0][0],lines[k][1][0]);
    }
    const tracks=Object.values(lines).flat();
    assert.equal(tracks.length,72);
    assert.ok(tracks.every(([,,text])=>language==='en'?/^[A-Za-z]/.test(text):/^\p{Script=Han}/u.test(text)));
    const {samples,sha}=verify('voice-'+language+'.wav',tracks);
    assert.equal(samples,meta[language].samples);
    assert.equal(sha,meta[language].sha256);
  }
});

test('37 段拟音互不重叠，连续抽牌、放牌、点击和碰撞使用不同录音',()=>{
  assert.equal(Object.keys(FOLEY).length,37);
  verify('tabletop.wav',Object.values(FOLEY));
  const f=new TableFoley({});
  for(const [name,count] of Object.entries({slip:6,place:4,lift:3,tap:3,die:4})){
    let prior;
    for(let n=0;n<100;n++){
      const key=f.next(name,count);
      assert.ok(FOLEY[key]);assert.notEqual(prior,key);prior=key;
    }
  }
});

function browser(t){
  globalThis.document={hidden:false};
  globalThis.window={AudioContext:class{},removeEventListener(){},addEventListener(){}};
  const original=globalThis.fetch;
  t.after(()=>{delete globalThis.document;delete globalThis.window;globalThis.fetch=original;});
}

test('关键时刻省略数字牌，完整报牌保留颜色，切换音色重置变体',t=>{
  browser(t);
  const voice=new UnoAnnouncer({preset:'en',detail:false,defaultOn:true});
  assert.equal(voice.actionSpeech({kind:'number',color:'r',value:3}),'');
  const key=voice.actionSpeech({kind:'reverse',color:'b'});
  assert.equal(key,'反转');
  assert.equal(voice.clipFor(key)[2],'Reverse!');
  assert.equal(voice.clipFor(key)[2],'Switch it up!');
  assert.equal(voice.clipFor(key)[2],'Reverse!');
  voice.setDetail(true);
  assert.equal(voice.actionSpeech({kind:'number',color:'r',value:3}),'红3');
  assert.equal(voice.actionSpeech({kind:'reverse',color:'b'}),'蓝反转');
  voice.setPreset('zh');
  assert.equal(voice.clipFor(key)[2],'反转！');
  voice.setPreset('classic');assert.equal(voice.clipFor('红3'),CLIPS['红3']);
  voice.setPreset('en');assert.equal(voice.clipFor(key)[2],'Reverse!');
  voice.stop();
});

test('快速切换时旧音库即使后解码也不会覆盖新语言，关闭后不再出声',async t=>{
  browser(t);
  const calls=[],pending={};
  globalThis.fetch=async path=>({ok:true,arrayBuffer:async()=>path});
  const ctx={state:'running',createGain:()=>({gain:{value:1},connect(){}}),
    decodeAudioData(path){return new Promise(resolve=>{pending[path.split('/').pop()]=resolve;});},
    createBufferSource(){return {connect(){},disconnect(){},stop(){},start(){calls.push(this.buffer);}};}};
  const voice=new UnoAnnouncer({context:()=>ctx,preset:'zh',defaultOn:true});
  const turn=()=>new Promise(r=>setImmediate(r));
  voice.uno();const zh=voice.loading;await turn();
  voice.setPreset('en');voice.uno();const en=voice.loading;await turn();
  pending['voice-en.wav']('English');await en;
  pending['voice-zh.wav']('中文');await zh;
  assert.deepEqual(calls,['English']);
  assert.equal(voice.buffer,'English');
  voice.toggle();voice.uno();assert.equal(voice.source,null);
  assert.deepEqual(calls,['English']);voice.dispose();
});

test('桌面拟音跟随牌的方向与触地时刻，静音和离开牌桌会清除等待中的声音',async t=>{
  browser(t);
  const heard=[],pans=[];
  const ctx={currentTime:1,createBufferSource(){
    return {playbackRate:{},connect(){},disconnect(){},stop(){this.stopped=true;},
     start(at,start){heard.push({at,key:Object.keys(FOLEY).find(k=>FOLEY[k][0]===start),node:this});}};
  },createGain(){return {gain:{},connect(){},disconnect(){}};},
  createStereoPanner(){return {pan:{setValueAtTime(x){pans.push(x);},linearRampToValueAtTime(){}},connect(){},disconnect(){}};}};
  const bus={ctx,sfx:1,effects:{},calls:{enabled:true}};
  const f=new TableFoley(bus);f.bank={};
  const v={seat:0,seats:[{},{},{},{}]};
  f.event({type:'play',kind:'reverse',direction:-1,who:1},v,.42,false);
  assert.match(heard[0].key,/^lift/);assert.match(heard[1].key,/^place/);
  assert.ok(heard[1].at>1.37&&heard[1].at<=1.421);
  assert.deepEqual(heard.slice(2).map(e=>e.key),['reverseA','reverseB']);
  assert.ok(pans[0]<0&&pans[2]>0&&pans[3]<0);
  f.stop();assert.equal(f.nodes.size,0);assert.ok(heard.every(i=>i.node.stopped));
  f.bank=null;let ready;f.loading=new Promise(r=>{ready=r;});
  f.place();f.stop();f.bank={};ready();await f.loading;
  bus.sfx=0;f.lift();assert.equal(heard.length,4);
});

test('有人说话时角色报牌自动调低，结束后恢复到刚设的音量',t=>{
  browser(t);
  const v=new UnoAnnouncer({preset:'zh',defaultOn:true});
  const values=[];
  v.ctx={currentTime:4};
  v.gain={gain:{setTargetAtTime(g){values.push(g);}}};
  v.setVolume(.81);v.setConversation(true);
  v.setVolume(.46);v.setConversation(true);v.setConversation(false);
  assert.deepEqual(values,[.81,.81*.42,.46*.42,.46]);
  assert.equal(v.volume,.46);
});

test('三首原旋律按段演奏，单个乐器音符不会越过相邻采样，换曲可停掉在途音符',async()=>{
  const {NOTES}=await import('../public/app/games/uno/instrument-bank.js');
  const {Ensemble}=await import('../public/app/games/uno/ensemble.js');
  const {BGM_TRACKS}=await import('../public/app/games/uno/bgm.js');
  assert.equal(Object.keys(NOTES).length,24);
  verify('trio.wav',Object.values(NOTES).map(([start,span])=>[start,span]));
  const calls=[];
  const ctx={currentTime:0,createBufferSource(){
    return {playbackRate:{},connect(){},disconnect(){},stop(){this.stopped=true;},
      start(t,begin,duration){
        assert.ok(t>=0&&duration>0&&Number.isFinite(t+duration));
        const key=Object.keys(NOTES).find(k=>NOTES[k][0]===begin);
        assert.ok(key && duration<=NOTES[key][1]+.000001,key);
        calls.push({key,node:this});
      }};
    },createGain(){return {gain:{setValueAtTime(){},linearRampToValueAtTime(){}},connect(){},disconnect(){}};}};
  const trio=new Ensemble();trio.samples={};
  for(const track of BGM_TRACKS.filter(t=>!t.url)){
    calls.length=0;
    const d=30/track.bpm;
    for(let k=0;k<8*track.melody.length;k++)trio.step(ctx,{},track,k,k*d+.075,d);
    assert.ok(calls.some(c=>c.key.startsWith('plucked')));
    const melodyTimbre={calm:'piano',bright:'bar',groove:'tine'}[track.id];
    assert.ok(calls.some(c=>c.key.startsWith(melodyTimbre)));
    trio.release();assert.ok(calls.every(c=>c.node.stopped));
    assert.equal(trio.nodes.size,0);
  }
});

test('同网关键报牌仅下载完整短句，204/异常前缀回退，切换语言后取消旧请求',async t=>{
  browser(t);
  const {introBytes,voiceBank}=await import('../public/app/games/uno/voice-bank.js');
  assert.equal(introBytes('classic'),0);
  for(const language of ['zh','en']){
    const wav=readFileSync(new URL('../public/assets/uno/voice-'+language+'.wav',import.meta.url));
    const n=introBytes(language),controller=new AbortController();
    assert.ok(n>44&&n<wav.byteLength*.30);
    const lines=Object.entries(VOICE_LINES[language]);
    for(const [key,items] of lines)for(const [offset,duration] of items){
      if(/^[红黄绿蓝]/.test(key))assert.ok(44+48000*offset>=n);
      else assert.ok(44+48000*(offset+duration)<n);
    }
    let requests=[];
    globalThis.fetch=async(path,options)=>{
      requests.push([path,options.headers?.Range]);
      return new Response(wav.subarray(0,n),{status:206});
    };
    const partial=await voiceBank(language,true,controller.signal);
    assert.deepEqual(requests,[['/assets/uno/voice-'+language+'.wav','bytes=0-'+(n-1)]]);
    const header=new DataView(partial);
    assert.equal(partial.byteLength,n);
    assert.equal(header.getUint32(4,true),n-8);
    assert.equal(header.getUint32(40,true),n-44);
    assert.deepEqual(Buffer.from(partial,44),wav.subarray(44,n));
    for (const bad of [null,Buffer.alloc(n),wav.subarray(0,n-3)]){
      requests=[];
      globalThis.fetch=async(path,{headers})=>{
        requests.push(headers?.Range);
        if(!headers)return new Response(wav);
        return new Response(bad,{status:bad?206:204});
      };
      assert.deepEqual(Buffer.from(await voiceBank(language,true,controller.signal)),wav);
      assert.deepEqual(requests,['bytes=0-'+(n-1),undefined]);
    }
    let count=0;
    globalThis.fetch=async()=>{count++;controller.abort();throw new Error('cancel');};
    await assert.rejects(()=>voiceBank(language,true,controller.signal),/cancel/);
    assert.equal(count,1);
  }
});


test('弱网下只播放仍在桌上的动作，保留手动试听和已起声的尾音',async t=>{
  browser(t);
  const lines=[],clips=[];
  const ctx={state:'running',currentTime:3,createGain:()=>({gain:{value:1,cancelScheduledValues(){},setValueAtTime(){},linearRampToValueAtTime(){}},connect(){},disconnect(){}}),
    createBufferSource(){return {connect(){},disconnect(){},stop(){this.stopped=true;},
      start(at,offset){clips.push(this);lines.push(offset);}};}};
  const voice=new UnoAnnouncer({context:()=>ctx,preset:'zh',detail:false,defaultOn:true});
  const deferred=()=>{
    voice.buffer=null;
    let finish;
    voice.loading=new Promise(ok=>{finish=()=>{voice.buffer={};voice.loading=null;ok();};});
    return async()=>{finish();await new Promise(r=>setImmediate(r));};
  };
  let resolve=deferred();
  voice.nextMove();voice.played({kind:'reverse',color:'r'});
  voice.nextMove();voice.played({kind:'number',color:'r',value:9});
  voice.nextMove();voice.played({kind:'wild'});
  await resolve();
  assert.deepEqual(lines,[VOICE_LINES.zh['变色'][0][0]]);
  const sounding=voice.source;
  voice.afterCard('还剩一张');
  voice.nextMove();voice.uno();
  voice.nextMove();voice.played({kind:'number',color:'b',value:3});
  assert.equal(voice.source,sounding);
  assert.equal(sounding.stopped,undefined);
  assert.equal(voice.pending,null);
  assert.equal(voice.current.then,null);
  sounding.onended();await new Promise(r=>setTimeout(r,75));
  assert.equal(voice.current,null);
  resolve=deferred();
  voice.audition('加四');voice.nextMove();voice.played({kind:'number',value:3,color:'b'});
  await resolve();
  assert.deepEqual(lines,[VOICE_LINES.zh['变色'][0][0],VOICE_LINES.zh['加四'][0][0]]);
  voice.stop();
  voice.say('反转',.08);voice.nextMove();
  assert.ok(clips.at(-1).stopped);assert.equal(voice.current,null);
  voice.dispose();
});
