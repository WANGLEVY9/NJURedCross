import {createGame,playCard} from '../../../../../shared/src/uno.js';
import {tableChange} from './gameplay.js';
// 练习使用完整的 108 张牌，以确定洗牌种子与合法操作到达所需局面。
export function randomSeed(){return crypto.getRandomValues(new Uint32Array(1))[0];}
export function startSolo(preset='',opts={}){
 const known={special:14,choice:70,transfer:271,red:66,blue:301,many:112,finish:21};
 const practice=Object.hasOwn(known,preset);
 const options=practice?{profile:'legacy',seed:known[preset],playerCount:preset==='finish'?2:4,
   cardsPerPlayer:preset==='many'?20:preset==='finish'?2:7}:
   {seed:randomSeed(),playerCount:opts.count||4,winCondition:opts.win||'first',profile:opts.profile||'legacy'};
 let state=createGame(options),event=null,seq=0;
 const routes={red:['c16','c1','c5','c107'],blue:['c11','c15','c2','c105'],transfer:['c15','c4','c1','c106']};
 if(Object.hasOwn(routes,preset)){
   const moves=routes[preset];
   for(const card of moves){
     const after=playCard(state,state.turn,card,seq===3?'b':null);
     event=tableChange(state,after);state=after;seq++;
   }
 }
 return {state,seq,preset:practice?preset:'',event,difficulty:opts.level||'normal'};
}
