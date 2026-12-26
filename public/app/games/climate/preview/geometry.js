// Normalized plan of the observatory table. Sample along the perimeter, not at equal angles.
// This keeps the short ends of the oval usable in landscape and portrait.
export const power=2.55;
export const circle=Math.PI*2;
export function point(a,b,angle){
  const x=Math.sin(angle),y=-Math.cos(angle);
  const scale=(Math.abs(x)**power+Math.abs(y)**power)**(-1/power);
  return [x*a*scale,y*b*scale];
}

export function perimeter(a,b,count){
  const steps=720,arc=[0],curve=[point(a,b,0)];
  for(let j=1;j<=steps;j++){
    const [x,y]=point(a,b,circle*j/steps);
    const prev=curve[j-1];
    curve.push([x,y]);
    arc.push(arc[j-1]+Math.hypot(x-prev[0],y-prev[1]));
  }
  let k=1;
  return Array.from({length:count},(_,i)=>{
    const length=arc[steps]*i/count;
    while(arc[k]<length&&k<steps)k++;
    const t=(k-1+(length-arc[k-1])/(arc[k]-arc[k-1]))/steps;
    const [x,y]=point(a,b,circle*t);
    const dx=curve[k][0]-curve[k-1][0],dy=curve[k][1]-curve[k-1][1];
    return {x,y,angle:Math.atan2(dy,dx)};
  });
}

export function layout(w,h,count,privateDesk=false){
  const short=Math.min(w,h),tall=w<h*.86;
  const cx=w/2,cy=h*.486;
  const rx=w*.491,ry=h*.468;
  const rim=Math.max(8,short*.050);
  let size=privateDesk?Math.min(112,short*.184):Math.min(130,short*.144);
  // Allow rectangular nameplates without rotating the text at the far end of the table.
  if(privateDesk)size=Math.min(size,w*.18,h*.182);
  size=Math.max(privateDesk?48:33,size);
  const ax=rx-rim-size*(privateDesk ? .66 : .72),ay=ry-rim-size*(privateDesk ? .64 : .71);
  const seats=perimeter(ax,ay,count);
  for(let i=0;i<count;i++)for(let j=0;j<i;j++){
    const dx=Math.abs(seats[i].x-seats[j].x),dy=Math.abs(seats[i].y-seats[j].y);
    size=Math.min(size,privateDesk?Math.max(dx/1.06,dy/1.04):Math.max(dx,dy)/1.045);
  }
  return {w,h,cx,cy,rx,ry,rim,short,tall,seats,size};
}
