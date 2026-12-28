import {test} from 'node:test';
import assert from 'node:assert/strict';
import {UnoAnnouncer} from '../public/app/games/uno/announce.js';
import {CLIPS} from '../public/app/games/uno/clips.js';

function player(t){
 globalThis.window={AudioContext:class{}};
 globalThis.document={hidden:false};
 t.after(()=>{delete globalThis.window;delete globalThis.document;});
 const lines=[],mix=[],clips=[];
 const a=new UnoAnnouncer({onSpeaking:v=>mix.push(v)});
 a.enabled=true;a.gain={gain:{setTargetAtTime(){}}};a.buffer={};
 a.ctx={state:'running',createBufferSource(){
    const n={stop(){this.stopped=true;},connect(){},disconnect(){this.off=true;},
     start(_now,offset){lines.push(Object.keys(CLIPS).find(k=>CLIPS[k][0]===offset));}};
    clips.push(n);return n;
 }};
 t.after(()=>a.stop());
 return {a,lines,mix,clips};
}
const end=async a=>{a.source.onended();await new Promise(r=>setTimeout(r,76));};
const reverse={kind:'reverse',color:'g'},three={kind:'number',value:3,color:'g'};
test('播报正在说的尾音不被切断，赢牌语音排在最后一张后面',async t=>{
 const {a,lines,mix,clips}=player(t);
 a.played(reverse);a.afterCard('还剩一张');await end(a);
 a.played(three);a.afterCard('你赢了');
 assert.equal(lines.at(-1),'还剩一张');
 assert.equal(clips[1].stopped,undefined);
 await end(a);await end(a);await end(a);
 assert.deepEqual(lines,['绿反转','还剩一张','绿3','你赢了']);
 assert.deepEqual(mix.filter(k=>!k),[false]);
 assert.equal(a.source,null);
});
test('快速轮转只留最近一次待播动作，过时提示和旧消息不排队',async t=>{
 const {a,lines}=player(t);
 a.uno();a.played(reverse);a.afterCard('还剩一张');a.played(three);
 await end(a);await end(a);
 assert.deepEqual(lines,['乌诺','绿3']);
 assert.equal(a.source,null);
});
test('取消播报同步清除尚未播放的结算与后续动作',async t=>{
 const {a,lines,clips}=player(t);
 a.played(three);a.afterCard('你赢了');a.stop();
 assert.equal(clips[0].stopped,true);
 assert.equal(clips[0].onended,null);
 a.uno();await end(a);
 assert.deepEqual(lines,['绿3','乌诺']);
});
test('初次点击等本地录音就绪，但切换对局后不播放旧声音',async t=>{
 const {a,lines}=player(t);
 a.buffer=null;
 let decoded;
 a.loading=new Promise(r=>{decoded=r;});
 a.uno();a.stop();a.buffer={};decoded();await a.loading;
 assert.equal(lines.length,0);
 a.played(three);a.setVolume(0);
 assert.deepEqual(lines,['绿3']);
 assert.equal(a.source,null);
});
