from style import *
def toss(p,k,players=4):
    hit(p,'menu');hit(p,'new')
    if k=='Big':snap(p,'rollStart')
    p.locator('#players').select_option(str(players))
    p.locator('#starter').select_option('roll')
    hit(p,'start')
    p.wait_for_selector('#ritual[open]')
    render=p.locator('#ritual').get_attribute('data-render')
    snap(p,'roll'+k,220)
    print(k,'render',render,p.locator('#rollStatus').inner_text(),p.locator('#ritual').evaluate('e=>[e.clientHeight,e.scrollHeight]'))
    if not k=='Lite':assert render=='model'
    until(p,"/先出牌/.test(document.getElementById('rollStatus').textContent)&&document.querySelector('.leader')",timeout=15000)
    snap(p,'roll'+k+'End',35)
    v=p.evaluate("JSON.parse(sessionStorage.getItem('wutong-uno.v1.solo'))")
    print(v['state']['log'][-1])
    assert v['state']['players'][v['state']['turn']]['name']+'先出牌' in v['state']['log'][-1]
    p.wait_for_selector('#ritual',state='hidden')
    assert not p.errors,p.errors
def test_toss(file=None):
 with game(file=file) as (b,url):
    p=bind(b.new_page(viewport={'width':1310,'height':810},device_scale_factor=1.5))
    p.goto(url)
    p.wait_for_selector('#hand button')
    try:
        toss(p,'Big')
        for w,h,k,n in [(390,844,'Mobile',4),(360,640,'Three',3),(667,320,'Wide',4),(320,568,'Tiny',4),(768,900,'Two',2)]:
            target(p,w,h)
            toss(p,k,n)
        hit(p,'settings');p.locator('#quality').select_option('eco');hit(p,'close')
        toss(p,'Lite',4)
        print(p.warnings[:6],p.errors)
    except:
        snap(p,'rollProblem');raise
if __name__=='__main__':test_toss(sys.argv[1] if len(sys.argv)>1 else None)
