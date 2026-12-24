from multi import *
def run(folder='.'):
 with game(folder=folder) as (b,url):
    a=seat(b,url,'听松',1060,678)
    code=a.locator('.roomCode strong').inner_text()
    a.evaluate("""Object.defineProperty(navigator,'clipboard',{value:undefined,configurable:true})""")
    hit(a,'copy')
    link=a.locator('#manualLink input')
    assert link.is_visible() and link.input_value()==url+'?room='+code
    hit(a,'voice')
    q=seat(b,url,'月光',390,844,code,True)
    a.wait_for_selector('[data-voice-seat="1"]')
    assert a.locator('#peopleLevel').inner_text().count('月光')==1
    hit(a,'close')
    a.locator('#roomProfile').select_option('duel')
    until(q,"document.getElementById('roomProfile').value==='duel'")
    hit(a,'startRoom')
    ps=[a,q]
    num=0;kinds=set()
    for lap in (1,2):
     for p in ps:p.wait_for_selector('#app[data-phase=playing] .uno-card--button')
     a.wait_for_timeout(600)
     try:
      for j in range(1200):
        v=get(a)
        assert v['round']==lap
        if v['phase']=='over':break
        p=ps[v['turn']]
        other=ps[1-v['turn']]
        my=get(p)
        assert my['myTurn'] and my['seq']==v['seq']
        if j==3:
           p.reload();p.wait_for_selector('#app[data-phase=playing] .uno-card--button')
           restored=get(p)
           assert [restored[k] for k in ('seq','round','seat','selfHand','top')]==[my[k] for k in ('seq','round','seat','selfHand','top')]
        if j==6:
           hit(other,'record');other.fill('#chatText','第'+str(lap)+'局加油！');other.locator('#chatForm button').click();hit(other,'close')
           assert get(other)['seq']==my['seq']
        until(p,"document.querySelector('#turn').textContent.includes('轮到你')")
        if my['canChallenge'] and j%2==0:hit(p,'challenge');hit(p,'doChallenge')
        else:actnext(p,my)
        deadline=time.time()+4
        while time.time()<deadline:
            nxt=get(a)
            if nxt['seq']==v['seq']+1:break
            a.wait_for_timeout(95)
        assert nxt['seq']==v['seq']+1,(lap,j,v['seq'],nxt['seq'])
        kinds.add(nxt['event'].get('kind') or nxt['event']['type']);num+=1
      v=get(a)
      assert v['phase']=='over', (lap,num,v['seq'])
      for p in ps:p.wait_for_selector('[data-page=results][open]',timeout=6000)
      assert get(q)['scores']==v['scores'] and v['scores'][v['winner']]>0
      shot(q,'roundEnd'+str(lap))
      print('round',lap,'steps',j,'winner',v['winner'],'scores',v['scores'],flush=True)
      if lap==1:
        vote(a);q.wait_for_timeout(195)
        assert get(a)['rematchVotes']==[0]
        vote(q);q.wait_for_timeout(250)
        v2=get(q);assert v2['round']==2 and v2['scores']==v['scores'] and v2['profile']=='duel'
     except:
      print('lap',lap,'action',j,'player',my['seat'],'event',my['event'],'legal',my['legal'],flush=True)
      for k,p in enumerate(ps):shot(p,'rallyFail'+str(k));print(p.locator('body').inner_text()[:310])
      raise
    assert not any(p.errors for p in ps)
    print('RALLY OK',num,'actions,',sorted(kinds))
    (out/'rally-test.json').write_text(json.dumps(dict(rounds=2,actions=num,events=sorted(kinds),reload=True,rematch=True,permissionlessCopy=True),ensure_ascii=False,indent=2),'utf8')
if __name__=='__main__':run(sys.argv[1] if len(sys.argv)>1 else '.')
