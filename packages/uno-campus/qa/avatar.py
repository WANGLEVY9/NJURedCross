from multi import *
from mobile import snap,play_data
def test(folder='.'):
 with game(folder=folder) as (b,url):
  p=bind(b.new_page(viewport=dict(width=390,height=844),is_mobile=True,has_touch=True))
  try:
   p.goto(url);p.wait_for_selector('#hand button')
   hit(p,'menu');snap(p,'newGuide',950);hit(p,'gege')
   p.locator('[data-pose="14"]').tap()
   hit(p,'wear')
   until(p,"document.getElementById('wear').textContent==='当前头像'")
   snap(p,'portrait394')
   hit(p,'close');hit(p,'close')
   assert p.locator('#portrait').get_attribute('data-asset')=='gege-14.webp'
   p.reload();p.wait_for_selector('#hand button')
   assert p.locator('#portrait').get_attribute('data-asset')=='gege-14.webp'
   snap(p,'withGege')
   hit(p,'friends');p.fill('#name','小梅');hit(p,'create')
   p.wait_for_selector('[data-page=lobby][open]')
   code=p.locator('.roomCode strong').inner_text()
   q=seat(b,url,'小杭',1210,768,code)
   assert get(q)['seats'][0]['portrait']==14
   hit(q,'gege')
   q.locator('[data-pose="4"]').click();hit(q,'wear')
   q.wait_for_selector('#wear:disabled')
   hit(q,'close');q.wait_for_selector('#sheet[data-page=lobby]')
   until(p,"document.querySelector('.lobbySeat[data-uno-seat=\"1\"] img').src.endsWith('gege-04.webp')")
   hit(p,'startRoom')
   for pp in (p,q):pp.wait_for_selector('#app[data-phase=playing] .uno-card--button')
   until(q,"document.querySelector('.foe img').src.endsWith('gege-14.webp')")
   snap(q,'avatarTogether',1300);logs=stats(q)['draws']
   hit(p,'settings');snap(p,'portraitSettings',200);hit(p,'gege');hit(p,'resetPortrait')
   until(q,"document.querySelector('.foe img').src.endsWith('avatar-xiaohong.webp')")
   hit(p,'close');assert p.locator('#sheet').get_attribute('data-page')=='settings'
   hit(p,'close')
   assert get(q)['seq']==0 and logs==stats(q)['draws'] and not q.errors and not p.errors
   print('PORTRAIT PASS')
  except:
   snap(p,'pfail')
   print(p.locator('body').inner_text()[:300])
   raise
if __name__=='__main__':test(sys.argv[1] if len(sys.argv)>1 else '.')
