from style import *
# During a complete roll the scoreboard must never shift the skip target.
def verify(file):
 with game(file=file) as (b,url):
    page=bind(b.new_page(viewport={'width':320,'height':568},device_scale_factor=1.5))
    page.add_init_script("""let shifts=[], times=[];window.__archive=[];
    function measure() {
       let b=document.getElementById('skipRoll');
       if(b?.offsetWidth){
         const r=b.getBoundingClientRect();
         const v=[r.x,r.y,r.width,r.height];
         const stable=shifts.length&&shifts.at(-1).slice(0,4).every((it,i)=>Math.abs(it-v[i])<0.05);
         if(!stable)shifts.push(v.concat([Math.round(performance.now()),getComputedStyle(b).translate,document.querySelector('#rollStatus').innerText]));
         times.push(performance.now());
       } else if(times.length) {
         window.__archive.push({shifts,frames:times.length});
         shifts=[];times=[];
       }
       requestAnimationFrame(measure)
    } requestAnimationFrame(measure);""")
    page.goto(url);page.wait_for_selector('#hand button')
    for w,h,n in [(320,568,4),(375,667,4),(667,320,4),(844,390,3),(390,844,2),(828,1112,4)]:
      target(page,w,h)
      hit(page,'menu');hit(page,'new')
      page.select_option('#players',str(n));page.select_option('#starter','roll');hit(page,'start')
      page.wait_for_selector('#ritual[open]')
      el=page.locator('#ritual')
      original=page.evaluate("""()=> {
        const b=document.querySelector('#skipRoll'), tray=document.querySelector('#ritual');
        const r=()=>{const {x,y,width,height}=b.getBoundingClientRect();return [x,y,width,height,tray.scrollHeight-tray.clientHeight]};
        const status=document.querySelector('#rollStatus');
        const pre=status.textContent,a=r();
        status.textContent='测试姓名测试姓名测试掷出 6 点，先出牌';const resized=r();
        status.textContent=pre;
        return [a,resized]
      }""")
      page.wait_for_selector('#ritual',state='hidden',timeout=22000)
      page.wait_for_timeout(150)
      result=page.evaluate("window.__archive.at(-1)")
      print(w,original,result,flush=True)
      assert original[0]==original[1] and original[1][-1]<=1
      assert len(result['shifts'])==1, result
    assert not page.errors
if __name__=='__main__':verify(sys.argv[1])
