from mobile import *
def meter(p):
 p.add_init_script("""const gl=WebGL2RenderingContext.prototype,draw=gl.drawElements;window.draws=0;gl.drawElements=function(...args){draws++;return draw.apply(this,args)};
 window.watch=()=>{window.trace=[];const start=performance.now();
 function run(){let now=performance.now()-start;trace.push([Math.round(now),document.querySelectorAll('.receiving').length,draws,document.querySelector('#hand').scrollLeft]);if(now<1050)requestAnimationFrame(run)}
 requestAnimationFrame(run)};""")
def test_motion(folder='.'):
 with game(folder=folder) as (b,url):
    p=bind(b.new_page(viewport={'width':1200,'height':760}))
    meter(p);p.goto(url);p.wait_for_selector('#hand button')
    p.evaluate("localStorage.setItem('wutong-uno.v1.speed',JSON.stringify('slow'))")
    p.wait_for_timeout(480)
    id='[data-card=c23]';card=p.locator(id+' .card-body')
    x,y=center_el(p,id+' .card-body',.5)
    p.mouse.move(x,y);p.wait_for_timeout(440)
    def pos():return card.evaluate("""el=>{
      const a=new DOMMatrixReadOnly(getComputedStyle(el).transform);
      const b=new DOMMatrixReadOnly(getComputedStyle(el.parentNode).transform);
      const m=a.multiply(b);
      return [m.m13,m.m23,m.m33,Math.hypot(m.m11,m.m12,m.m13),Math.hypot(m.m21,m.m22,m.m23),el.offsetHeight/el.offsetWidth]}""")
    first=pos();p.mouse.move(x+22,y-19);p.wait_for_timeout(410);second=pos();p.wait_for_timeout(575);third=pos();print('3D sample',*[list(map(lambda n:round(n,3),a)) for a in (first,second,third)])
    assert all(abs(a[3]-a[4])<.001 and abs(a[5]-1.525)<.04 for a in (first,second,third)),'non-rigid'
    assert abs(first[0]-second[0])>.018 and abs(second[1]-third[1])>.002,'no tilt'
    p.mouse.move(16,241)
    for wh in [(1200,760),(390,844),(667,320)]:
      target(p,*wh);pick(p,'blue');p.wait_for_timeout(350);hit(p,'challenge')
      p.evaluate("""document.querySelector('[data-action=doChallenge]').addEventListener('click',()=>watch(),{once:true})""")
      hit(p,'doChallenge');p.wait_for_timeout(1130)
      tt=p.evaluate('trace');trans=[tt[0]]+[el for k,el in enumerate(tt[1:]) if el[1]!=tt[k][1]]+[tt[-1]]
      print('six-card transfer',wh,trans,flush=True)
      assert not tt[-1][1] and tt[-1][2]>tt[0][2]
      hit(p,'menu');hit(p,'new');p.select_option('#starter','fixed');p.evaluate("document.querySelector('[data-action=start]').addEventListener('click',()=>watch(),{once:true})")
      hit(p,'start');p.wait_for_timeout(1130);tt=p.evaluate('trace')
      tr=[tt[0]]+[el for k,el in enumerate(tt[1:]) if el[1]!=tt[k][1]]+[tt[-1]]
      print('deal',wh,tr[:2],tr[-2:])
      assert not p.locator('.receiving').count() and max(a[1] for a in tt)>0 and tt[-1][2]>tt[0][2]
      p.wait_for_timeout(510);rest=p.evaluate('draws');p.wait_for_timeout(295);assert p.evaluate('draws')==rest
    assert not p.errors
    q=bind(b.new_page(viewport={'width':390,'height':844},reduced_motion='reduce',has_touch=True,is_mobile=True))
    q.goto(url);q.wait_for_selector('#hand button');pick(q,'choice');q.locator('[data-card=c100]').tap();q.wait_for_timeout(245)
    assert play_data(q)['state']['turn']==2 and not q.locator('.receiving').count() and not q.errors
    print('reduced motion ok')
 with game(args=('--disable-webgl',),folder=folder) as (b,url):
    p=bind(b.new_page(viewport={'width':667,'height':320},is_mobile=True,has_touch=True));p.goto(url)
    p.wait_for_selector('#app[data-graphics=flat]')
    pick(p,'choice');p.locator('[data-card=c103]').tap();p.locator('[data-color=g]').tap()
    assert play_data(p)['state']['currentColor']=='g'
    hit(p,'menu');hit(p,'new');p.select_option('#starter','roll');hit(p,'start');p.wait_for_selector('#ritual[open]')
    snap(p,'flatDice',185)
    p.wait_for_selector('#ritual',state='hidden',timeout=18000)
    assert play_data(p)['state']['players'][0]['hand'] and not p.errors
    print('WebGL disabled OK')
if __name__=='__main__':test_motion(sys.argv[1] if len(sys.argv)>1 else '.')
