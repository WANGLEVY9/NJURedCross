from mobile import *
def ids(p):
 return p.eval_on_selector_all('#hand [data-card]','nodes=>nodes.map(el=>el.dataset.card)')
def pos(p):
 return p.eval_on_selector('#hand','el=>[el.scrollLeft,el.scrollWidth-el.clientWidth]')
def tests(file=None):
 with game(file=file) as (b,url):
    for w,h,ismob in [(1270,768,False),(667,320,True),(390,844,True)]:
     p=bind(b.new_page(viewport=dict(width=w,height=h),has_touch=ismob,is_mobile=ismob,device_scale_factor=1.3))
     p.goto(url);p.wait_for_selector('#hand button');p.wait_for_timeout(260)
     p.evaluate("localStorage.setItem('wutong-uno.v1.speed',JSON.stringify('slow'))")
     try:
       pick(p,'many');p.wait_for_timeout(280)
       before=ids(p);assert len(before)==len(set(before))==20 and before[0]=='c67'
       print(w,'me',p.locator('#me').evaluate("""e=>[e.scrollWidth,e.clientWidth,e.scrollHeight,e.clientHeight,[...e.querySelectorAll('.details,.details>*')].map(q=>[q.nodeName,q.offsetWidth,q.clientWidth,q.scrollWidth,q.textContent?.slice(0,12)])]"""),'scroll',pos(p),flush=True)
       assert pos(p)[1]>15
       b1=p.locator('#hand').bounding_box()
       x=b1['x']+.75*b1['width'];y=b1['y']+.55*b1['height']
       if not ismob:
          p.mouse.move(x,y);p.mouse.wheel(0,185);p.wait_for_timeout(250)
          a,m=pos(p)
          assert a>=90,(a,m)
          p.mouse.down();p.mouse.move(x-240,y+3,steps=10);p.mouse.up();p.wait_for_timeout(250)
          assert pos(p)[0]>=min(a+180,m-1) and play_data(p)['seq']==0
          p.mouse.wheel(0,-3000);p.wait_for_timeout(300)
          assert pos(p)[0]==0
       for i in range(4):
          hit(p,'sort');p.wait_for_timeout(294)
          order=ids(p);assert sorted(order)==sorted(before) and play_data(p)['seq']==0
          if i==2: assert order==before
          assert pos(p)[0]<1
       assert order[-1]=='c104'
       if ismob:
          d=touch(p)
          for attempt in range(14):
            a,m=pos(p)
            if m-a<1:break
            d('touchStart',x,y)
            for i in range(1,10):d('touchMove',x-b1['width']*.059*i,y)
            d('touchEnd');p.wait_for_timeout(420)
       else:
          p.mouse.move(x,y);p.mouse.wheel(0,3400);p.wait_for_timeout(290)
       a,m=pos(p);assert m-a<1 and play_data(p)['seq']==0,(a,m)
       def edge(cid,side):
          r=p.locator('#hand [data-card='+cid+'] .card-body').bounding_box()
          xx=r['x']+r['width']*side;yy=r['y']+r['height']*.57
          assert p.evaluate("([x,y])=>document.elementFromPoint(x,y).closest('[data-card]')?.dataset.card",[xx,yy])==cid
          (p.touchscreen.tap if ismob else p.mouse.click)(xx,yy)
       snap(p,'edge'+str(w),0)
       edge('c104',.82)
       p.locator('[data-color=b]').click()
       assert play_data(p)['event']['card']['id']=='c104'
       pick(p,'many')
       hit(p,'sort');hit(p,'sort');p.wait_for_timeout(360)
       assert ids(p)==before and pos(p)[0]<1
       edge('c67',.18)
       assert play_data(p)['event']['card']['id']=='c67'
       if not ismob:
          pick(p,'choice');p.wait_for_timeout(290);n=ids(p).index('c100')+1
          p.keyboard.press(str(n));assert play_data(p)['event']['kind']=='skip'
          pick(p,'finish');p.keyboard.press('u');assert play_data(p)['event']['type']=='uno'
          p.keyboard.press('1');p.wait_for_timeout(650);p.keyboard.press('1')
          p.wait_for_selector('[data-page=results][open]')
       assert not p.errors,p.errors
       print(w,'PASS')
     except:
       snap(p,'handsError',0);print('latest',ids(p),pos(p),play_data(p)['seq']);raise
     p.close()
if __name__=='__main__':tests(sys.argv[1] if len(sys.argv)>1 else None)
