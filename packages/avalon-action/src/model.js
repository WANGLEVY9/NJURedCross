// One continuous turned profile, shared by the live pieces and their offline sheet.
// Preserve the 08 footprint (radius .51) and height (1.511) at every camera angle.
export const ivory=[.868,.736,.554], cinnabar=[.396,.010,.017];

export function turnPawn(){
  const rows=[],indices=[],sides=48;
  // Metalness, roughness, then colour. The last byte selects the porcelain glaze.
  const ceramic=[6,24,0,0,0,255],gold=[219,34,216,165,87,0];
  // Each point carries radius, height and the soft occlusion at the foot and throat.
  let start=[0,0,.47],previous=[],finish=ceramic;
  function curve(a,b,end,steps,material=ceramic){
    // Reuse positions but split normals and colour at the two gilt edges.
    if(material!==finish){previous=[];finish=material}
    const [p,q,r,s]=[start,a,b,end];
    for(let k=previous.length?1:0;k<=steps;++k){
      const t=k/steps,u=1-t;
      const sample=i=>u*u*u*p[i]+3*u*u*t*q[i]+3*u*t*t*r[i]+t*t*t*s[i];
      const tangent=i=>u*u*(q[i]-p[i])+2*u*t*(r[i]-q[i])+t*t*(s[i]-r[i]);
      const radius=sample(0),z=sample(1),dr=tangent(0),dz=tangent(1);
      const scale=127/Math.hypot(dr,dz),ring=[];
      const pole=radius===0;
      for(let j=0;j<(pole?1:sides);++j){
        const theta=j*Math.PI*2/sides,x=Math.cos(theta),y=Math.sin(theta);
        ring.push(rows.length/16);
        for(const axis of [radius*x,radius*y,z-2.448]){
          const v=Math.round(axis*7000);rows.push(v&255,(v>>8)&255);
        }
        rows.push(Math.round(x*dz*scale)&255,Math.round(y*dz*scale)&255,Math.round(-dr*scale)&255,
          Math.round(sample(2)*255),...material);
      }
      if(previous.length){
        for(let j=0;j<sides;++j){
          const next=(j+1)%sides;
          if(previous.length>1)indices.push(previous[j],previous[next],pole?ring[0]:ring[next]);
          if(!pole)indices.push(previous.length===1?previous[0]:previous[j],ring[next],ring[j]);
        }
      }
      previous=ring;
    }
    start=end;
  }
  curve([.12,0,.48],[.34,0,.53],[.445,0,.59],1);
  curve([.482,0,.66],[.498,.026,.77],[.498,.077,.85],4);
  curve([.508,.08,.97],[.51,.086,1],[.51,.096,1],3,gold);
  curve([.51,.108,1],[.505,.12,1],[.487,.125,1],3,gold);
  curve([.46,.249,.99],[.228,.374,1],[.185,.707,.88],12);
  curve([.204,.71,1],[.214,.723,1],[.214,.736,1],3,gold);
  curve([.214,.75,1],[.204,.764,1],[.181,.767,.91],3,gold);
  curve([.175,.842,.69],[.191,.901,.65],[.239,.95,.78],6);
  curve([.291,1.003,.89],[.332,1.083,.97],[.332,1.181,1],6);
  curve([.332,1.363,1],[.184,1.511,1],[0,1.511,1],10);
  const buf=new ArrayBuffer(8+rows.length+indices.length*2);
  new Uint32Array(buf,0,2).set([rows.length/16,indices.length]);
  new Uint8Array(buf,8).set(rows);
  new Uint16Array(buf,8+rows.length).set(indices);
  return buf;
}
