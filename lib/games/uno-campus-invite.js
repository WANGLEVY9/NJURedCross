// Only the origin the user chose at launch and a four-character room code
// can ever enter this QR code. No network request or seat token is needed.
import QR from 'qrcode';
export function roomLink(origin,code,site=false){
 if(!/^[A-HJ-NP-Z2-9]{4}$/.test(code)||typeof code!=='string')throw RangeError('四位房间码错误');
 return new URL((site?'/games/uno-campus':'/')+'?room='+code,origin).href;
}
export function inviteSvg(origin,code,site=false){
 const value=roomLink(origin,code,site);
 const m=QR.create(value,{errorCorrectionLevel:'M'}).modules;
 const n=m.size+8;
 const paths=[];
 for(let y=0;y<m.size;y++){
   let start=-1;
   for(let x=0;x<=m.size;x++){
     if(x<m.size&&m.get(y,x)){if(start<0)start=x;}
     else if(start>=0){paths.push('M'+(start+4)+' '+(y+4)+'h'+(x-start)+'v1h-'+(x-start)+'z');start=-1;}
   }
 }
 return '<svg xmlns="http://www.w3.org/2000/svg" width="'+(n*8)+'" height="'+(n*8)+'" viewBox="0 0 '+n+' '+n+'" shape-rendering="crispEdges">'+
 '<rect width="100%" height="100%" fill="white"/><path fill="#101b2b" d="'+paths.join('')+'"/></svg>';
}
