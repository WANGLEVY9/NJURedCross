import {poseFile,validPose} from './poses.js';
export function portraitFile(seat,index){
  if(seat?.kind==='human'&&validPose(seat.portrait))return poseFile(seat.portrait);
  if(seat?.kind==='ai'&&['格格','红格格'].includes(seat.name))return 'honggege.webp';
  return avatar[index]||avatar[0];
}
export const $=id=>document.getElementById(id);
export const asset=name=>globalThis.UNO_LOCAL_FILES?.[name]||(/^(?:gege-|act-|campus\.)/.test(name)?'/assets/campus/':['north.webp','nju.png','njurc.webp','honggege.webp'].includes(name)?'/assets/workshop/':'/assets/uno/')+name;
export const avatar=['avatar-xiaohong.webp','avatar-xiaonan.webp','avatar-xiaosuhe.webp','avatar-gege.webp'];
export const fmt=s=>String(s??'').replace(/[<>&"']/g,c=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;',"'":'&#39;'}[c]));
export const limit=(v,a,b)=>Math.min(b,Math.max(a,v));
export const campusSite=globalThis.location?.pathname?.startsWith('/games/uno-campus/')===true;
export const localFile=globalThis.location?.protocol==='file:'||Boolean(globalThis.UNO_LOCAL_FILES);
export function store(key,value,session=false){
  try{const db=session?sessionStorage:localStorage;
    const k='wutong-uno.v1.'+key;
    if(value===undefined)return JSON.parse(db.getItem(k));
    if(value===null)db.removeItem(k);else db.setItem(k,JSON.stringify(value));
  }catch{return null;}
}
export function center(el,outer=$('app')){
  if(!el)return null;
  const a=el.getBoundingClientRect(),b=outer.getBoundingClientRect();
  return {x:a.left+.5*a.width-b.left,y:a.top+.5*a.height-b.top,w:el.offsetWidth||a.width,h:el.offsetHeight||a.height};
}
export const cloths={blue:{title:'夜航蓝',bar:'#152942'},green:{title:'松石绿',bar:'#0d3331'}};
export function useCloth(theme=store('cloth')){
  const k=Object.hasOwn(cloths,theme)?theme:'blue';
  document.documentElement.dataset.cloth=k;
  document.querySelector('meta[name="theme-color"]').content=cloths[k].bar;
  return k;
}
export const paths={
  heart:'M12 20.5 3.9 12C-1 6.7 6.2.5 12 6.6 17.8.5 25 6.7 20.1 12Z',
  qr:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h3v3h4v4m-7-1v1m7-7v.1',
  smile:'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20ZM8.4 10V9m7.2 1V9M7.8 14Q12 20 16.2 14',
  deck:'M8.5 6h10q2 0 2 2v11q0 2-2 2h-10q-2 0-2-2V8q0-2 2-2Z M4 17l-1-12q0-1.8 1.8-2l10-1 M10 13.5h7 M13.5 10v7',
  cards:'M9 7h9q2 0 2 2v10q0 2-2 2H9q-2 0-2-2V9q0-2 2-2Z M4 17 2.8 5q0-1.8 1.8-2l10-1',
  question:'M9 9a3.1 3.1 0 1 1 4.7 2.8q-1.7 1-1.7 2.2 M12 17.2v.1 M3 11.5A9 9 0 1 0 12 3M7 4.6l-.1.1',
  pass:'M5 5v14l10-7L5 5z M19 5v14',
  volume:'M4 10v4 M8 6v12 M12 3v18 M16 6v12 M20 10v4',
  magic:'M3 20 16 7l2 2L5 22z M12 11l2 2 M6 3v5M3.5 5.5h5 M17.5 15v5 M15 17.5h5 M19 2v3 M17.5 3.5h3',
  palette:'M12 3a9 9 0 1 0 0 18c3 0-1-5 3-5h2a5 5 0 0 0 5-5c0-4.6-4.4-8-10-8Z M6 12h.4 M9 8h.4 M14 7h.4 M18 10h.4',
  exit:'M11 4H5q-2 0-2 2v12q0 2 2 2h6 M10 12h11 M17 8l4 4-4 4',
  trophy:'M7 4h10v5a5 5 0 0 1-10 0V4zM7 6H3v1a5 5 0 0 0 5 5M17 6h4v1a5 5 0 0 1-5 5 M12 14v6 M8 20h8',
  add:'M12 5v14 M5 12h14',minus:'M5 12h14',
  send:'M3 4l18 8-18 8 3-8-3-8z M6 12h8',
  chat:'M9 19H6l-3 2V6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9 M8 9h8 M8 13h5',
  swatch:'M7 3H4c-1.2 0-2 .8-2 2v13a4 4 0 1 0 8 0V5c0-1.2-.8-2-2-2Z M6 17.7v.3 M11 9l5-5 5 5-10 10M16 15h6v6H8',
  dice:'M7 3h10a4 4 0 0 1 4 4v10a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V7a4 4 0 0 1 4-4 M8 8v.3 M12 12v.3 M16 16v.3',
  chevron:'M9 5l7 7-7 7',
  repeat:'M4 10V7a2 2 0 0 1 2-2h13l-3-3 M19 5l-3 3 M20 14v3a2 2 0 0 1-2 2H5l3 3 M5 19l3-3',
  mic:"M9 5a3 3 0 0 1 6 0v7a3 3 0 0 1-6 0z M5 10v1a7 7 0 0 0 14 0v-1 M12 18v4 m-3 0h6",
  sound:"M3 16v-7l6 -1 4 -4v16l-4 -4z M16 9q3 3 0 6 M19 6q5 6 0 12",
  music:"M9 17V5l12 -2v12 M9 9l12 -2 M9 17a3 2.6 -12 1 0-.01 0 M21 15a3 2.6 -12 1 0-.01 0",
  sliders:"M3 6h4m4 0h10 M3 12h11m4 0h3 M3 18h6m4 0h8 M7 6a2 2 0 1 1 4 0a2 2 0 1 1-4 0 M14 12a2 2 0 1 1 4 0a2 2 0 1 1-4 0 M9 18a2 2 0 1 1 4 0a2 2 0 1 1-4 0",
  back:"M19 12H4l7 -7m-7 7 7 7",
  arrow:"M5 12h14l-5 -5m5 5 -5 5",
  sort:"M7 21V4L3 8m4 -4 4 4M17 3v17l-4 -4m4 4 4 -4",
  note:"M4 4h16v13H11l-5 4v-4H4z M8 9h8m-8 4h5",
  clock:"M20 8a8 8 0 1 0 0 8M20 3v5h-5M12 7v5l3 2",
  flip:"M4 8h14l-4 -4 M20 16H6l4 4",
  mute:"M9 5a3 3 0 0 1 6 0v6 M9 9v3a3 3 0 0 0 4 3 M5 10v1a7 7 0 0 0 12 5 M19 11v-1M12 18v4 m-3 0h6 M3 3l18 18",
  people:'M3 19v-1a5 5 0 0 1 5-5h3a5 5 0 0 1 5 5v1 M13 7a3.5 3.5 0 1 1-7 0a3.5 3.5 0 0 1 7 0 M16 4a3.4 3.4 0 0 1 0 6.5 M17.5 13.5q4 1 4 5.5',
  close:'M5 5l14 14M19 5L5 19', menu:'M4 6h16M4 12h16M4 18h11',
  full:'M4 9V4h5m6 0h5v5M4 15v5h5m6 0h5v-5', copy:'M9 8h11v13H9zM6 16H4V3h11v2',
  play:'M6 4L20 12 6 20Z',check:'M4 13l5 5L21 6',help:'M9 8a3 3 0 1 1 5 3l-2 1.5V14 M12 17v.1 M22 12a10 10 0 1 1-20 0a10 10 0 0 1 20 0',
  restart:'M3 11a9 9 0 1 1 2 7M3 4v7h7',
};
export const icon=name=>'<i class="icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round" stroke-linecap="round"><path d="'+paths[name]+'"/></svg></i>';
export function setupIcons(){for(const el of document.querySelectorAll('[data-icon]'))el.outerHTML=icon(el.dataset.icon);}
export const gem=color=>'<span class="gem tint '+color+'" aria-hidden="true"></span>';
export function toast(text,duration=2400){
  const box=$('toast');clearTimeout(box.timeout);box.textContent=text;box.hidden=false;
  const dest=document.querySelector('dialog[open]')||document.body;
  if(box.parentNode!==dest)dest.append(box);
  box.timeout=setTimeout(()=>{box.hidden=true;},duration);
}
export function seatSpot(id,v){
  const n=v.seats.length,rel=(id-v.seat+n)%n;
  return (n===2?['home','north']:n===3?['home','west','east']:['home','west','north','east'])[rel];
}
export function reduceMotion(){
  return document.documentElement.dataset.motion==='still'||(document.documentElement.dataset.motion!=='full'&&matchMedia('(prefers-reduced-motion: reduce)').matches);
}
