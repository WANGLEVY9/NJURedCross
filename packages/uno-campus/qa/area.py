from mobile import *
meter="""(()=>{
 window.metrics=[];window.edges=[];
 const port=WebGL2RenderingContext.prototype.viewport;
 WebGL2RenderingContext.prototype.viewport=function(...args){
   const r=port.apply(this,args),c=this.canvas;
   if(c.id!=='scene')return r;
   let x=parseFloat(c.style.left),y=parseFloat(c.style.top),w=parseFloat(c.style.width),h=parseFloat(c.style.height);
   metrics.push([x,y,w,h,c.width,c.height]);
   if(metrics.length%8===2){
     queueMicrotask(()=>{
       const check=(name,u,v,W,H)=>{
         const bytes=new Uint8Array(W*H*4);this.readPixels(u,v,W,H,this.RGBA,this.UNSIGNED_BYTE,bytes);
         let alpha=0;for(let i=3;i<bytes.length;i+=4)alpha=Math.max(alpha,bytes[i]);
         if(alpha>8)edges.push([name,Math.round(x),Math.round(y),Math.round(w),Math.round(h),alpha]);
       };
       if(x>1)check("L",0,0,1,c.height);
       if(y>1)check("T",0,c.height-1,c.width,1);
       if(x+w<innerWidth-1)check("R",c.width-1,0,1,c.height);
       if(y+h<innerHeight-1)check("B",0,0,c.width,1);
     });
   }
   return r;
 };
})();"""
def run(folder='.'):
 data=[]
 with game(folder=folder) as (b,url):
    for w,h in [(1280,720),(390,844),(667,320),(320,568),(828,1112)]:
      p=bind(b.new_page(viewport=dict(width=w,height=h),device_scale_factor=1.5))
      p.add_init_script(meter+"localStorage.setItem('wutong-uno.v1.speed',JSON.stringify('slow'));localStorage.setItem('wutong-uno.v1.quality',JSON.stringify('high'));")
      p.goto(url);p.wait_for_selector('#hand button')
      until(p,"document.getElementById('app').dataset.marks==='solid'");p.wait_for_timeout(130)
      try:
       for mode,cid in [('special','c106'),('special','c23'),('special','c21'),('choice','c100'),('blue','six')]:
         if cid!='c106':pick(p,mode);p.wait_for_timeout(240)
         p.evaluate('metrics=[];edges=[]')
         if cid=='six':hit(p,'challenge');hit(p,'doChallenge')
         else:p.locator('[data-card='+cid+']').click()
         if cid=='c106':p.locator('[data-color=b]').click()
         if cid in ['c106','c23','c21']:snap(p,'gl-'+str(w)+'-'+cid,492);p.wait_for_timeout(710)
         else:p.wait_for_timeout(1160)
         met,lim=p.evaluate('[metrics,edges]')
         used=max(d[2]*d[3] for d in met)
         assert p.locator('#app').get_attribute('data-marks')=='solid' and len(met)>=3
         assert not lim,(w,cid,lim[:3])
         data.append(dict(width=w,height=h,event=cid,area=round(used/(w*h),4),clip=False))
       assert not p.errors,p.errors
       print(w,[r['area'] for r in data[-5:]],flush=True)
      except:
       print('err',w,p.warnings[:2],p.errors);snap(p,'areaError');raise
      p.close()
 (out/'render-region.json').write_text(json.dumps(data,indent=2),'utf8')
if __name__=='__main__':run(sys.argv[1] if len(sys.argv)>1 else '.')
