from mobile import *
def campus(file=None):
 with game(file=file) as (b,url):
    p=bind(b.new_page(viewport={'width':1230,'height':758},device_scale_factor=1.5))
    p.goto(url);p.wait_for_selector('#hand button')
    p.evaluate("localStorage.setItem('wutong-uno.v1.speed',JSON.stringify('slow'))")
    try:
     hit(p,'menu');snap(p,'campusMenu')
     hit(p,'gege')
     assert p.locator('[data-pose]').count()==14
     for name in ['smile','wand','turn','flag','smile']:
       p.locator('[data-reel="'+name+'"]').click()
       until(p,"document.querySelector('.showGege').dataset.film==='"+name+"'")
       if name in ('wand','smile'):snap(p,'gege-'+name,824)
     for val in ['7','4','6','14','5']:
       p.locator(f'[data-pose="{val}"]').click()
       until(p,"document.querySelector('.showGege').naturalWidth===400")
     snap(p,'gege-all')
     hit(p,'returnGege');hit(p,'practice');snap(p,'campusChoices')
     p.locator('[data-preset=transfer]').click()
     snap(p,'campusTransfer')
     assert p.locator('#hand .is-playable').count()==1
     assert '变色转罚' in p.locator('#hint').inner_text()
     p.locator('[data-card=c102]').click();p.locator('[data-color=r]').click()
     assert play_data(p)['state']['pendingDraw']==4 and play_data(p)['event']['drawn']==0
     hit(p,'menu');hit(p,'new');p.select_option('#starter','roll');hit(p,'start')
     p.wait_for_selector('#ritual[open]')
     snap(p,'campusRoll',260)
     p.wait_for_selector('#ritual',state='hidden',timeout=18000);p.wait_for_timeout(830)
     pick(p,'finish');hit(p,'uno')
     p.locator('[data-card=c47]').click();p.wait_for_timeout(560);p.locator('[data-card=c31]').click()
     p.wait_for_selector('[data-page=results][open]')
     until(p,"document.querySelector('#sheet .hero').dataset.film==='smile'")
     snap(p,'campusWin',896)
     hit(p,'close')
     pick(p,'special')
     for w,h in [(390,844),(320,568),(667,320),(828,1112)]:
       target(p,w,h);hit(p,'menu');snap(p,'campusMenu'+str(w))
       hit(p,'gege');snap(p,'campusGege'+str(w))
       assert p.locator('#panel').evaluate('b=>b.clientWidth>=b.scrollWidth-1')
       p.locator('[data-reel=wand]').click()
       hit(p,'close');hit(p,'practice');snap(p,'campusChoices'+str(w));hit(p,'close')
       hit(p,'menu');hit(p,'new');p.select_option('#starter','roll');hit(p,'start')
       p.wait_for_selector('#ritual[open]');snap(p,'campusRoll'+str(w),236)
       assert p.locator('#ritual').evaluate('b=>b.clientHeight>=b.scrollHeight-1')
       hitSkip=p.locator('#skipRoll')
       if hitSkip.is_visible():hitSkip.click()
       p.wait_for_selector('#ritual',state='hidden',timeout=18000)
     print('CAMPUS PASS',p.warnings[:4]);assert not p.errors,p.errors
    except:
      snap(p,'campusProblem');print('error',p.locator('body').inner_text()[-260:]);raise
if __name__=='__main__':campus(sys.argv[1] if len(sys.argv)>1 else None)
