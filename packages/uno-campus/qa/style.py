from take import *
def snap(p,n,ms=280):
    p.wait_for_timeout(ms)
    p.screenshot(path=out/(n+'.png'),scale='css',timeout=5500)
def change(p,theme):
    hit(p,'settings')
    p.locator('[data-fabric="'+theme+'"]').click()
    assert p.locator('html').get_attribute('data-cloth')==theme
    hit(p,'close')
def style(path=None):
 with game(file=path) as (b,url):
    p=bind(b.new_page(viewport={'width':828,'height':1112},device_scale_factor=1.5))
    p.goto(url);p.wait_for_selector('#hand button')
    until(p,"document.getElementById('app').dataset.graphics==='webgl2'")
    for theme in ['blue','green']:
        if theme=='green':change(p,theme);p.reload();p.wait_for_selector('#hand button')
        assert p.locator('html').get_attribute('data-cloth')==theme
        for w,h in ([(828,1112),(683,652),(390,844),(1366,768),(844,390),(667,320),(360,640),(1270,770)] if theme=='blue' else [(828,1112),(390,844),(1440,900)]):
            target(p,w,h);snap(p,'style'+theme+str(w))
            info0=info(p)
            print(w,info0['state'],[k for k in info0['overflow'] if not k[0].startswith('uno-card') and k[0] not in ('deck','discard')],p.locator('#hand').evaluate('el=>el.scrollWidth-el.clientWidth'))
    p.locator('[data-card=c23]').hover();snap(p,'styleHover')
    hit(p,'settings');snap(p,'styleSettings');hit(p,'close')
    hit(p,'menu');snap(p,'styleMenu');hit(p,'practice');snap(p,'stylePractice');hit(p,'close')
    p.locator('[data-card=c106]').click()
    snap(p,'stylePicker')
    print('warn',p.warnings[:6]);assert not p.errors,p.errors
if __name__=='__main__':style(sys.argv[1] if len(sys.argv)>1 else None)
