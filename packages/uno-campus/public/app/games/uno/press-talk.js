// Push-to-talk is opt-in. Browser permission and a live session must already
// exist. No reconnect, focus change or setting restore can reopen the mic.
export function bindPush(voice,button,changed){
 let held=null;
 function begin(key){
   if(held!==null||!voice.active||!voice.push||document.hidden||document.querySelector('dialog[open]'))return;
   held=key;voice.setMuted(false);changed();
 }
 function release(key){
   if(held===null||key!==undefined&&held!==key)return;
   held=null;if(voice.active&&voice.push)voice.setMuted(true);
   changed();
 }
 button.addEventListener('pointerdown',e=>{
   if(!e.isPrimary||e.button!==0||!voice.push)return;
   e.preventDefault();
   try{button.setPointerCapture(e.pointerId);}catch{return;}
   begin(e.pointerId);
 });
 button.addEventListener('contextmenu',e=>e.preventDefault());
 for(const name of ['lostpointercapture','pointercancel','pointerup'])button.addEventListener(name,e=>release(e.pointerId));
 window.addEventListener('pointerup',e=>release(e.pointerId),true);
 window.addEventListener('pointercancel',e=>release(e.pointerId),true);
 window.addEventListener('keydown',e=>{
   if(e.repeat||e.altKey||e.metaKey||e.ctrlKey||e.isComposing||!voice.active||!voice.push)return;
   if(e.target.closest?.('input,textarea,select,[contenteditable],dialog')||document.querySelector('dialog[open]'))return;
   if(e.code==='KeyV'||button===e.target&&['Space','Enter'].includes(e.code)){
     e.preventDefault();begin(e.code);
   }
 });
 window.addEventListener('keyup',e=>release(e.code),true);
 for(const name of ['pagehide','blur','offline'])window.addEventListener(name,()=>release());
 document.addEventListener('visibilitychange',()=>{if(document.hidden)release();});
 return ()=>release();
}
