/* global cancelAnimationFrame, document, performance, requestAnimationFrame, window */
/* One set of physical faces for the small DOM dice and the large rolling pair.
   The large pair is projected onto a transparent canvas over the felt. */
export const facePoints=[[5],[1,9],[1,5,9],[1,3,7,9],[1,3,5,7,9],[1,3,4,6,7,9]]
export const angles=[[0,0],[0,-90],[90,0],[-90,0],[0,90],[0,180]]
const rad=Math.PI/180
const limit=(x,a=0,b=1)=>Math.min(b,Math.max(a,x))
function rotate([x,y,z],axis,angle){
 const c=Math.cos(angle),s=Math.sin(angle)
 return axis===0?[x,y*c-z*s,z*c+y*s]:axis===1?[x*c+z*s,y,z*c-x*s]:[x*c-y*s,y*c+x*s,z]
}
const unit=[[1,0,0],[0,1,0],[0,0,1]]
const faces=angles.map(([x,y])=>unit.map(v=>rotate(rotate(v,0,-x*rad),1,-y*rad)))
const width=460,height=248,scale=91
// A short free flight, followed by three smaller rebounds. Contact heights
// shrink with the square of the change in airtime at constant gravity.
const beats=[[0,352,544,645,702],[54,451,655,762,820]]
// Retime the same physical motion. Slower playback must not enlarge the bounces.
const physicalEnd=beats[1].at(-1)
export const settleAt=1100
export const impacts=beats.flatMap(times=>times.slice(1).map((at,i)=>({at:at*settleAt/physicalEnd,i}))).sort((a,b)=>a.at-b.at)
export function diePose(elapsed,which,value){
 const ms=Math.min(elapsed,settleAt)*physicalEnd/settleAt
 const t=beats[which],dir=which?1:-1
 const u=limit((ms-t[0])/(t.at(-1)-t[0]))
 let j=0
 while(j<t.length-2&&ms>t[j+1])j++
 const duration=t[j+1]-t[j],p=limit((ms-t[j])/duration)
 const hop=4*p*(1-p)
 const lift=.91*(duration/380)**2*hop
 const initial=(1-u)**2
 const [rx,ry]=angles[value-1]
 const axis=dir*(which?1.23:1.06)
 const twist=(1-u)**1.64
 const xTip=-(which?8.8:11.7)*twist+.15*hop*(1-u)
 const yTip=axis*twist*(value%2?5.1:6.45)
 const yaw=dir*(.112+.015*(value%3)+twist*.95)
 const pitch=.29
 const orient=v=>{
  v=rotate(rotate(v,1,ry*rad),0,rx*rad)
  v=rotate(rotate(v,1,yTip),0,xTip)
  return rotate(v,2,yaw)
 }
 const geometry=unit.map(orient)
 // Vertical support function of a cube with radius .13 bevels.
 const above=.37*geometry.reduce((a,v)=>a+Math.abs(v[2]),0)+.13
 const traveled=1-initial
 const x=width/2+dir*(73+37*initial-4*Math.sin(Math.PI*traveled))
 const y=125+(which?3:-3)+20*initial
 const center=y-(above-.5+lift)*scale*Math.sin(pitch)-lift*18
 const tilt=v=>rotate(v,0,pitch)
 return {x,y,center,lift,size:scale*(1+lift*.115),axes:geometry.map(tilt),
  planes:faces.map((face,n)=>({n,u:tilt(orient(face[0])),v:tilt(orient(face[1])),normal:tilt(orient(face[2]))}))}
}
function silhouette(axes){
 const pts=[]
 for(const i of [-.37,.37])for(const j of [-.37,.37])for(const k of [-.37,.37])
  pts.push([0,1].map(a=>i*axes[0][a]+j*axes[1][a]+k*axes[2][a]))
 pts.sort((a,b)=>a[0]-b[0]||a[1]-b[1])
 function chain(points){
  const out=[]
  for(const p of points){
   while(out.length>1){
    const a=out[out.length-2],b=out.at(-1)
    if((b[0]-a[0])*(p[1]-a[1])>(b[1]-a[1])*(p[0]-a[0]))break
    out.pop()
   }
   out.push(p)
  }
  return out.slice(0,-1)
 }
 return [...chain(pts),...chain(pts.reverse())]
}
function shadow(g,pose){
 const {x,y,lift}=pose
 g.save();g.translate(x+6+lift*12,y+24+lift*14)
 g.scale(92+lift*22,51+lift*12)
 const shade=g.createRadialGradient(0,0,.06,0,0,1)
 shade.addColorStop(0,'#03140fe3');shade.addColorStop(.52,'#07161599');shade.addColorStop(1,'#062c1f00')
 g.globalAlpha=.92-lift*.62;g.fillStyle=shade;g.fillRect(-1,-1,2,2);g.restore()
}
function body(g,{x,center,size,axes,planes}){
 g.save();g.translate(x,center);g.scale(size,size)
 const rim=g.createLinearGradient(-.18,-.53,.21,.59)
 rim.addColorStop(0,'#fffef1');rim.addColorStop(.54,'#f6dcaf');rim.addColorStop(.91,'#af7648');rim.addColorStop(1,'#895435')
 g.beginPath()
 const corners=silhouette(axes)
 const edgeAngles=corners.map(([x,y],i)=>{
  const next=corners[(i+1)%corners.length]
  return Math.atan2(x-next[0],next[1]-y)
 })
 // A rounded box is the sum of the inner cube and a sphere. Clip the
 // projected faces to that exact outline, including in edge-on views.
 corners.forEach(([x,y],i)=>g.arc(x,y,.13,edgeAngles.at(i-1),edgeAngles[i]))
 g.closePath();g.fillStyle=rim;g.fill();g.clip()
 for(const {n,u,v,normal:m}of planes.sort((a,b)=>a.normal[2]-b.normal[2])){
  if(m[2]<=.015)continue
  g.save();g.transform(u[0],u[1],v[0],v[1],m[0]*.495,m[1]*.495)
  const light=limit(.23+.82*m[2]-.25*m[0]-.47*m[1])
  const ivory=(d)=>'rgb('+[182+85*light+d,129+125*light+d,80+147*light+d].map(x=>Math.round(limit(x,0,255))).join(',')+')'
  const base=g.createLinearGradient(-.41,-.44,.45,.5)
  base.addColorStop(0,ivory(32));base.addColorStop(.45,ivory(16));base.addColorStop(1,ivory(-3))
  g.fillStyle=base;g.beginPath()
  if(g.roundRect)g.roundRect(-.461,-.461,.922,.922,.107)
  else g.rect(-.461,-.461,.922,.922)
  g.fill()
  g.strokeStyle='rgba(255,251,228,'+(.09+light*.55)+')';g.lineWidth=.012;g.stroke()
  const red=n===0||n===3,r=n===0?.162:.089
  for(const pt of facePoints[n]){
   const px=((pt-1)%3-1)*.274,py=(Math.floor((pt-1)/3)-1)*.274
   g.beginPath();g.arc(px,py+.007,r+.009,0,2*Math.PI)
   g.fillStyle='rgba(255,255,243,.88)';g.fill()
   const pit=g.createLinearGradient(px-r*.4,py-r,px+r*.36,py+r)
   pit.addColorStop(0,red?'#710d19':'#06131c')
   pit.addColorStop(.47,red?'#c21d2b':'#15313a')
   pit.addColorStop(1,red?'#fb5140':'#395456')
   g.fillStyle=pit;g.beginPath();g.arc(px,py,r,0,2*Math.PI);g.fill()
   g.strokeStyle='#6c442639';g.lineWidth=.009;g.stroke()
  }
  g.restore()
 }
 g.restore()
}
// Use the same projection for the button, score slip and rule prompts.
const thumbnails=new Map()
export function dieImage(value){
 if(thumbnails.has(value))return thumbnails.get(value)
 const c=document.createElement('canvas')
 c.width=176;c.height=184
 const g=c.getContext('2d')
 if(!g)return null
 body(g,{...diePose(settleAt,0,value),x:88,center:92,size:141})
 const src=c.toDataURL('image/png')
 thumbnails.set(value,src)
 return src
}
export function throwPair(canvas,roll,quiet,signal,audio){
 const g=canvas.getContext('2d')
 if(!g)return null
 const ratio=Math.max(1,Math.min(2.25,window.devicePixelRatio*1.35))
 canvas.width=Math.round(width*ratio);canvas.height=Math.round(height*ratio)
 g.setTransform(canvas.width/width,0,0,canvas.height/height,0,0)
 return new Promise(resolve=>{
  let request,last=-1
  const start=performance.now()
  const stop=()=>{cancelAnimationFrame(request);resolve(false)}
  function frame(now){
   const ms=quiet?settleAt:Math.min(settleAt,Math.max(0,now-start))
   const dice=[diePose(ms,0,roll.d1),diePose(ms,1,roll.d2)]
   g.clearRect(0,0,width,height)
   dice.forEach(p=>shadow(g,p));dice.forEach(p=>body(g,p))
   if(!quiet){
    const hit=impacts.find(v=>v.at>last&&v.at<=ms&&ms-v.at<75)
    if(hit)audio.play('hit',hit.i)
   }
   last=ms
   if(ms<settleAt)request=requestAnimationFrame(frame)
   else{
    canvas.dataset.settled='true'
    signal.removeEventListener('abort',stop)
    resolve(true)
   }
  }
  if(signal.aborted)return resolve(false)
  signal.addEventListener('abort',stop,{once:true})
  frame(start)
 })
}
