from mobile import *
def check(file=None):
 with game(file=file) as (b,url):
  p=bind(b.new_page(viewport=dict(width=1280,height=720)))
  p.goto(url);p.wait_for_selector('#hand button')
  until(p,"document.getElementById('app').dataset.marks==='solid'")
  p.evaluate("localStorage.setItem('wutong-uno.v1.speed',JSON.stringify('slow'))")
  p.wait_for_timeout(340)
  x,y=center_el(p,'[data-card=c21] .card-body',.42)
  p.mouse.move(x,y);p.wait_for_timeout(280)
  assert p.locator('#hand .raised').count()==1
  p.mouse.click(x,y);p.wait_for_timeout(515)
  print('hover-after',p.locator('#hand .raised').count())
  snap(p,'plusTwo',0)
  assert not p.locator('#hand .raised').count()
  x,y=center_el(p,'#hand button:nth-child(2) .card-body')
  p.mouse.move(x,y);p.wait_for_timeout(60)
  assert p.locator('#hand .raised').count()==1
  pick(p,'special');p.mouse.move(100,130)
  p.evaluate("window.gfx=document.querySelector('#scene').getContext('webgl2').getExtension('WEBGL_lose_context');gfx.loseContext()")
  until(p,"document.getElementById('app').dataset.graphics==='flat'")
  assert p.locator('#scene').is_hidden()
  p.wait_for_timeout(330)
  p.evaluate('gfx.restoreContext()')
  until(p,"document.getElementById('app').dataset.marks==='solid'")
  assert p.locator('#scene').is_visible()
  p.locator('[data-card=c106]').click();hit(p,'close')
  assert play_data(p)['seq']==0
  assert not p.errors,p.errors
  print('HOVER, DECLINE AND GL RECOVERY PASS')
if __name__=='__main__':check(sys.argv[1] if len(sys.argv)>1 else None)
