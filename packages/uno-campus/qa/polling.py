from multi import *
from mobile import snap
def test(folder='.'):
 with game(folder=folder) as (b,url):
    one=b.new_context(viewport=dict(width=1170,height=700))
    one.add_init_script("Object.defineProperty(window, 'EventSource', {value:undefined})")
    a=bind(one.new_page())
    open_table(a,url);hit(a,'friends');a.fill('#name','路遥');hit(a,'create')
    a.wait_for_selector('[data-page=lobby][open]');code=a.locator('.roomCode strong').inner_text()
    q=seat(b,url,'晨晨',390,844,code,True)
    try:
      until(a,"document.getElementById('link').innerText.includes('轮询同步')&&document.getElementById('panel').innerText.includes('晨晨')",timeout=6500)
      hit(a,'startRoom')
      for p in [a,q]:p.wait_for_selector('#app[data-phase=playing] .uno-card--button')
      until(a,"document.getElementById('link').innerText.includes('轮询同步')",timeout=5500)
      v=get(q);assert v['turn']==0 and v['hostSeat']==0 and v['seats'][0]['connected']
      t=time.monotonic()
      while time.monotonic()-t<22.5:
        v=get(q)
        assert v['hostSeat']==0 and v['seats'][0]['connected'] and v['seq']==0
        a.wait_for_timeout(1000)
      print('poll guest retained as host after 22s',flush=True)
      a.close();t=time.monotonic();was_off=was_taken=was_host=False
      while time.monotonic()-t<39:
        v=get(q);s=v['seats'][0]
        elapsed=round(time.monotonic()-t,1)
        if not s['connected'] and not was_off:
            print('offline',elapsed,flush=True);was_off=True
        if v['hostSeat']==1 and not was_host:
            print('host moved',elapsed,flush=True);was_host=True
        if s['auto'] and not was_taken:
            print('computer',elapsed,flush=True);was_taken=True
        if was_off and was_taken and was_host and v['seq']>0:break
        q.wait_for_timeout(400)
      assert not s['connected'] and s['auto'] and v['hostSeat']==1 and v['seq']>0
      assert not q.errors,q.errors
      print('POLLING PASS')
    except:
      for i,pp in enumerate([a,q]):
        if not pp.is_closed():
           print('status',pp.locator('body').inner_text()[:125])
           snap(pp,'pollError'+str(i))
      raise
if __name__=='__main__':test(sys.argv[1] if len(sys.argv)>1 else '.')
