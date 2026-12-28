from style import *
def center_el(page,sel,ratio=.5):
    b=(page.locator(sel).first).bounding_box()
    return b['x']+b['width']*.5,b['y']+b['height']*ratio
def play_data(p):
    return p.evaluate('JSON.parse(sessionStorage.getItem("wutong-uno.v1.solo"))')
def capture(page):
    return page.evaluate("""()=>{
      const b=id=>document.getElementById(id),bounds=node=>node.getBoundingClientRect();
      const keys=['hand','actions','mainMove','me','sort','deck','discard','colorChip','turn','mode','dir','callout','prompt','brand','hint','field','rack','shelf','challenge','uno','amount','origin','effect','verb'];
      const loc=key=>{const r=bounds(b(key));return [r.x,r.y,r.right,r.bottom].map(Math.round)};
      const fit=n=>{const r=bounds(n);return !n.offsetWidth||r.x>=-1&&r.y>=-1&&r.right<=innerWidth+1&&r.bottom<=innerHeight+1};
      const overs=keys.filter(k=>!fit(b(k)));
      const overText=keys.filter(k=>(k!=='me'||b(k).querySelector('.details').offsetWidth>0)&&!['deck','discard','shelf','hand','field','rack','brand'].includes(k)&&b(k).clientWidth>0&&(b(k).scrollWidth>b(k).clientWidth+2||b(k).scrollHeight>b(k).clientHeight+3));
      const rects=Object.fromEntries(keys.map(k=>[k,loc(k)]));
      const tests=[['turn','sort'],['mode','mic'],['callout','colorChip'],['challenge','mainMove'],['uno','mainMove'],['dir','colorChip'],['deck','discard'],['callout','discard'],['hand','mainMove'],['hand','challenge']];
      const overlaps=tests.filter(([a,c])=>{const u=bounds(b(a)),v=bounds(b(c));return Math.min(u.right,v.right)-Math.max(u.x,v.x)>1&&Math.min(u.bottom,v.bottom)-Math.max(u.y,v.y)>1});
      const hand=b('hand'),visible=[...document.querySelectorAll('#hand button .card-body')].filter(s=>{const r=bounds(s),h=bounds(hand);return r.left>=h.left-1&&r.top>=h.top-2&&r.bottom<=h.bottom+1&&r.right<=h.right+1});
      return {overs,overText,overlaps,rects,fullyInside:visible.length,scroll:hand.scrollWidth-hand.clientWidth,
       extra:[document.documentElement.scrollWidth-innerWidth,document.documentElement.scrollHeight-innerHeight],count:hand.children.length}
    }""")
def touch(page):
    cdp=page.context.new_cdp_session(page)
    def dispatch(k,x=0,y=0):
        cdp.send('Input.dispatchTouchEvent',{'type':k,'touchPoints':[] if k in ('touchEnd','touchCancel') else [dict(x=x,y=y,id=1,radiusX=1,radiusY=1)]})
    return dispatch
def touchActions(p,w,h):
    d=touch(p)
    sel='#hand [data-card=c23]'
    # Long press an elevated, playable corner and release. A subsequent tap must work.
    x,y=center_el(p,sel+' .card-body',.235)
    d('touchStart',x,y);p.wait_for_timeout(486)
    assert p.is_visible('#peek'), 'no preview'
    snap(p,'long%d'%w,0)
    d('touchEnd');p.wait_for_timeout(200)
    assert not p.is_visible('#peek') and play_data(p)['seq']==0
    x,y=center_el(p,sel+' .card-body',.055)
    p.touchscreen.tap(x,y);p.wait_for_timeout(156)
    assert play_data(p)['seq']==1 and play_data(p)['event']['kind']=='reverse'
    pick(p,'many');p.wait_for_timeout(330)
    assert p.locator('#hand button').count()==20
    b=p.locator('#hand').bounding_box()
    x=b['x']+b['width']*.78;y=b['y']+b['height']*.61
    d('touchStart',x,y);p.wait_for_timeout(61)
    for i in range(1,12):
        d('touchMove',x-i*b['width']*.044,y-2);p.wait_for_timeout(22)
    d('touchEnd');p.wait_for_timeout(700)
    scroll=p.locator('#hand').evaluate('e=>e.scrollLeft')
    assert scroll>20 and play_data(p)['seq']==0 and not p.is_visible('#peek'),scroll
    snap(p,'swipe%d'%w,0)
    p.locator('#sort').tap();p.wait_for_timeout(450)
    assert play_data(p)['seq']==0
    pick(p,'red');p.wait_for_timeout(270)
    p.locator('#challenge').tap();p.locator('[data-action=doChallenge]').tap()
    until(p,"document.querySelector('#origin').textContent.includes('成功')")
    p.wait_for_timeout(805)
    assert not p.locator('.receiving').count()
    pick(p,'blue');p.wait_for_timeout(230)
    p.locator('#challenge').tap();p.locator('[data-action=doChallenge]').tap()
    until(p,"document.querySelector('#origin').textContent.includes('失败')")
    p.wait_for_timeout(340);snap(p,'six%d'%w,0)
    p.wait_for_timeout(535)
    assert not p.locator('.receiving').count()
    pick(p,'special');p.wait_for_timeout(300)
    p.locator('[data-card=c106]').tap();p.locator('[data-color=g]').tap()
    p.wait_for_timeout(160)
    assert '绿' in p.locator('#colorChip').inner_text()
    pick(p,'special');p.wait_for_timeout(320)
    assert not p.errors,p.errors
    return round(scroll)
def mobile(path=None):
 results=[]
 with game(file=path) as (b,url):
    p=bind(b.new_page(viewport={'width':390,'height':844},is_mobile=True,has_touch=True,device_scale_factor=2))
    p.goto(url);p.wait_for_selector('#hand button')
    p.evaluate("localStorage.setItem('wutong-uno.v1.speed',JSON.stringify('slow'))")
    try:
        for w,h in [(390,844),(667,320),(320,568),(360,640),(375,812),(412,915),(568,320),(640,360),(844,390),(915,412),(768,1024),(828,1112),(1024,768),(720,704),(600,565),(1280,600),(1366,768),(1920,1080),(430,932),(1280,720)]:
            target(p,w,h)
            p.wait_for_timeout(225)
            ss=capture(p)
            print(w,h,'hand',ss['fullyInside'],ss['scroll'],'text',ss['overText'],'off',ss['overs'],'overlap',ss['overlaps'],'extra',ss['extra'])
            results.append({'w':w,'h':h,**ss})
            assert ss['fullyInside']==ss['count']==7 and not ss['overs'] and not ss['overText'] and not ss['overlaps'] and max(ss['extra'])==0,ss
            if w in (390,667,320,568,828):snap(p,'mob%d'%w,0)
            if w in (390,667,320):
               print('touch',w,touchActions(p,w,h))
        assert not p.errors,p.errors
        print('mobile OK',p.warnings[:4])
    except:
        snap(p,'touchError')
        print('debug',play_data(p)['seq'],p.errors,info(p))
        raise
    finally:
        (out/'mobile.json').write_text(json.dumps(results,indent=2,ensure_ascii=False),'utf8')
if __name__=='__main__':mobile(sys.argv[1] if len(sys.argv)>1 else None)
