from mobile import *
def check(file=None):
 with game(file=file) as (b,url):
  for w,h,touchscreen in [(1280,720,False),(390,844,True),(667,320,True),(320,568,True)]:
    p=bind(b.new_page(viewport=dict(width=w,height=h),device_scale_factor=1.25,is_mobile=touchscreen,has_touch=touchscreen))
    p.goto(url);p.wait_for_selector('#hand button');p.wait_for_timeout(480)
    p.evaluate("localStorage.setItem('wutong-uno.v1.speed',JSON.stringify('slow'))")
    d=touch(p)
    def drag(cid,way='play',delay=26):
       cx,cy=center_el(p,'#hand [data-card='+cid+'] .card-body')
       X,Y=center_el(p,'#discard')
       if touchscreen:d('touchStart',cx,cy)
       else:p.mouse.move(cx,cy);p.mouse.down()
       p.wait_for_timeout(delay)
       for i in range(1,11):
         t=i/10;v=min(1,t/.96)
         x=cx+(X-cx)*v*v
         y=cy+(Y-cy)*t
         if way=='back' and i>5:x,y=cx,cy-32
         if touchscreen:d('touchMove',x,y)
         else:p.mouse.move(x,y)
         p.wait_for_timeout(24)
         if i==4 and way=='play':snap(p,'liftDrag'+str(w),10)
       p.wait_for_timeout(90)
       if way=='hold':
          assert not p.locator('.carrying').count()
       else:
          assert p.locator('.carrying').count()==1,'no carry'
          if way!='back':assert p.locator('.ready.dropTarget').count()==1,'not ready'
       if way=='play':snap(p,'readyDrag'+str(w),0)
       if way=='cancel' and not touchscreen:p.keyboard.press('Escape')
       if touchscreen:d('touchCancel' if way=='cancel' else 'touchEnd')
       else:p.mouse.up()
       p.wait_for_timeout(300)
       assert not p.locator('.dropTarget,.carrying,.carried').count(), (way,p.locator('.dropTarget,.carrying,.carried').evaluate_all("a=>a.map(k=>[k.className,k.getAnimations().map(a=>[a.currentTime,a.playState])])"))
    try:
      for k in ['back','cancel','hold']:
         drag('c23',k,490 if k=='hold' else 50)
         assert play_data(p)['seq']==0 and not p.locator('#sheet[open]').count()
      drag('c23')
      assert play_data(p)['seq']==1 and play_data(p)['event']['kind']=='reverse'
      pick(p,'special');p.wait_for_timeout(320)
      drag('c106','color');assert play_data(p)['seq']==0
      p.locator('[data-color=b]').click()
      assert play_data(p)['seq']==1 and play_data(p)['event']['kind']=='wild4'
      pick(p,'many');p.wait_for_timeout(250)
      drag('c67','many');assert play_data(p)['seq']==1 and play_data(p)['event']['card']['id']=='c67'
      print(w,'DRAG PASS',flush=True)
      assert not p.errors
    except:
      print(w,p.locator('body').inner_text()[:198],play_data(p)['seq']);snap(p,'dragError');raise
    p.close()
if __name__=='__main__':check(sys.argv[1] if len(sys.argv)>1 else None)
