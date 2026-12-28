import {$,asset,fmt,icon,reduceMotion,limit} from './common.js';
import {poses,poseNames,poseFile,validPose} from './poses.js';

// The original 30 fps Blender performance, rendered on a transparent stage.
// Static poses remain the first paint and the reduced-motion replacement.
const reels={
  turn:{name:'转身入场',still:1},smile:{name:'眯眼笑',still:5},
  wand:{name:'挥动心杖',still:8},flag:{name:'挥旗加油',still:3}
};
const clips=new Map();
const still=()=>reduceMotion()||document.hidden||navigator.connection?.saveData||
   ['eco','adaptive'].includes($('app').dataset.graphics);
export function pose(k,cls='pose',alt='',lazy=false){
 return '<img class="'+cls+'" src="'+asset(poseFile(k))+'" alt="'+fmt(alt)+'" draggable="false"'+(lazy?' loading="lazy"':'')+'>';
}
export async function perform(img,key,manual=false){
 if(!img||!Object.hasOwn(reels,key))return;
 const ticket=img.ticket=(img.ticket||0)+1;
 if(!manual&&still())return;
 if(!manual&&matchMedia('(orientation:landscape) and (max-height:370px)').matches)return;
 let url='';
 try{
   if(!clips.has(key)){
     const ready=fetch(asset('act-'+key+'.webp')).then(r=>{
       if(!r.ok)throw Error('pose');return r.blob();
     });
     clips.set(key,ready);ready.catch(()=>clips.delete(key));
   }
   const blob=await clips.get(key);
   if(!img.isConnected||img.ticket!==ticket||document.hidden)return;
   // A distinct object URL restarts this one-shot without re-downloading or
   // seeking other instances of the same pose. No timer runs once it stops.
   url=URL.createObjectURL(blob);
   const frame=new Image();
   frame.src=url;await frame.decode();
   if(img.isConnected&&img.ticket===ticket&&!document.hidden){
     img.src=url;img.dataset.film=key;
     if(manual)img.alt='红格格 · '+reels[key].name;
     await img.decode().catch(()=>{});
   }
 }catch{/* Keep the static illustration if an animation is unavailable. */}
 finally{if(url)URL.revokeObjectURL(url);}
}
export function changePose(img,k){
 if(!img||!validPose(k))return;
 img.ticket=(img.ticket||0)+1;
 delete img.dataset.film;img.alt='红格格 · '+poseNames[k];img.src=asset(poseFile(k));
}
export function landscape(){
 return '<img class="lawn" alt="" draggable="false" src="'+asset('campus.webp')+'"><span class="dusk"></span>';
}
let welcomed=false;
export function sceneHeading(name){
 const head=$('sheet').querySelector('header');
 head.querySelector('.campusLead')?.remove();
 const front=name==='menu',join=name==='friends';
 head.classList.toggle('scenic',front||join);
 if(!front&&!join)return;
 const illustration=document.createElement('div');illustration.className='campusLead';
 illustration.innerHTML=landscape()+'<button type="button" class="guide" data-action="gege" aria-label="查看红格格的动作与造型" title="红格格的动作与造型">'+
  pose(front?3:1,'host')+'<span class="visit">'+icon('play')+'</span></button>';
 head.prepend(illustration);
 if(join)void perform(illustration.querySelector('.host'),'turn');
 if(front&&!welcomed){welcomed=true;void perform(illustration.querySelector('.host'),'flag');}
}
export function poseGrid(chat=false){
 return '<div class="poseGrid">'+poses.slice(1).map((label,i)=>{
   const k=i+1;
   return '<button type="button" class="poseButton" title="'+(chat?'发送'+label:poseNames[k])+'" data-action="'+
    (chat?'sticker':'outfit')+'" data-pose="'+k+'">'+pose(k,'tinyGege','',true)+'<span>'+label+'</span></button>';
 }).join('')+'</div>';
}
export function cast(current){
 const n=validPose(current)?current:1;
 return '<div class="photoStage" data-look="'+n+'">'+landscape()+pose(n,'showGege','红格格 · '+poseNames[n])+
   '<span id="takeLabel" role="status">'+poseNames[n]+'</span></div>'+
   '<div class="showControls">'+Object.entries(reels).map(([id,{name}])=>
    '<button type="button" class="soft" data-reel="'+id+'" data-action="reel">'+icon('play')+name+'</button>').join('')+'</div>'+
   '<div class="wardrobe"><h3 class="outfitLabel">造型</h3>'+
   '<button type="button" data-action="resetPortrait" id="resetPortrait" class="linkBtn">恢复默认</button>'+
   '<button type="button" data-action="wear" id="wear" class="soft">设为头像</button></div>'+poseGrid();
}
export function wardrobe(current){
 const stage=$('panel').querySelector('.photoStage');
 if(!stage)return;
 const k=Number(stage.dataset.look),active=k===current;
 $('wear').disabled=!validPose(k)||active;
 $('wear').textContent=active?'当前头像':'设为头像';
 $('resetPortrait').hidden=!validPose(current);
 for(const b of $('panel').querySelectorAll('[data-pose]')){
   const id=Number(b.dataset.pose);
   b.classList.toggle('worn',id===current);b.setAttribute('aria-pressed',String(id===k));
 }
}
export function exhibit(el,current){
 const img=$('panel').querySelector('.showGege');
 if(!img)return;
 const id=el.dataset.reel,k=Number(el.dataset.pose);
 for(const b of $('panel').querySelectorAll('[data-pose],[data-reel]'))
   b.setAttribute('aria-pressed',String(b===el));
 if(el.dataset.action==='reel'&&Object.hasOwn(reels,id)){
    img.parentNode.dataset.look='';
    $('takeLabel').textContent=reels[id].name;
    void perform(img,id,true);
 }else if(validPose(k)){
    img.parentNode.dataset.look=k;
    $('takeLabel').textContent=poseNames[k];changePose(img,k);
 }
 wardrobe(current);
 if($('panel').scrollTop>5)$('panel').scrollTo({top:0,behavior:'instant'});
}

// Reactions stay on the player's badge. A network replay, a chat notification
// behind a dialog, or a burst from another seat must never hide a drawn card.
const timers=new WeakMap();
export function react(m,v){
 if(!validPose(m?.pose)||v.phase!=='playing'||document.hidden||$('sheet').open||
    $('ritual').open||reduceMotion())return;
 const avatar=$('app').querySelector('[data-uno-seat="'+m.seat+'"] .avatar');
 if(!avatar||!avatar.offsetWidth)return;
 const old=avatar.querySelector('.emoji');if(old)old.remove();
 clearTimeout(timers.get(avatar));
 const el=document.createElement('span');el.className='emoji';
 el.innerHTML=pose(m.pose,'stamp','红格格 · '+poses[m.pose]);
 avatar.appendChild(el);
 const size=limit(avatar.offsetWidth*.27,8,20);
 // A small inertial lift, followed by a damped return and one rest.
 const frames=[];
 for(let i=0;i<=26;i++){
   const u=i/26;
   const t=u*1.44;
   const rise=1-Math.exp(-15*t)*(Math.cos(18*t)+.63*Math.sin(18*t));
   const settle=Math.min(1,(1-u)*6.7);
   const a=Math.max(0,Math.min(1.17,rise))*settle;
   frames.push({offset:u,transform:'translateY('+(-size*.24*a)+'px) rotate('+
     (Math.sin(t*15)*7*Math.exp(-4*t))+'deg) scale('+(.78+.46*a)+')',opacity:Math.min(1,a*2)});
 }
 if(el.animate)el.animate(frames,{duration:1440,fill:'both'});
 timers.set(avatar,setTimeout(()=>el.remove(),1490));
}
