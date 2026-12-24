from multi import *
from mobile import snap
def chats(p,pose):
    hit(p,'record')
    p.locator('#emojiDeck>summary').click()
    p.locator(f'[data-pose="{pose}"]').click()
    until(p,"document.getElementById('emojiDeck').open===false&&document.querySelector('.chatPose')")
    hit(p,'close')
def changes(folder='.'):
 with game(folder=folder) as (b,url):
    a=seat(b,url,'一禾',1270,768);code=a.locator('.roomCode strong').inner_text()
    q=seat(b,url,'仲夏',390,844,code,True)
    try:
     hit(q,'record');q.locator('#emojiDeck>summary').click()
     snap(q,'emotes')
     assert q.locator('[data-pose]').count()==14
     q.locator('[data-pose="5"]').tap()
     until(q,"document.querySelector('.chatPose')")
     hit(q,'close')
     hit(a,'record')
     until(a,"document.querySelector('.chatPose')")
     assert '比心' in a.locator('#messages').inner_text()
     hit(a,'close');startmic(a)
     hit(q,'voice');q.locator('#transmit').select_option('hold');hit(q,'startVoice')
     q.wait_for_selector('[data-action=hang]');hit(q,'close')
     until(a,"pcs.some(pc=>pc.connectionState==='connected')",timeout=18000)
     hit(a,'startRoom')
     for pp in [a,q]:pp.wait_for_selector('#app[data-phase=playing] .uno-card--button')
     a.wait_for_timeout(1500)
     before=get(q);shots=stats(a)['draws']
     chats(q,13);a.locator('.emoji').wait_for(timeout=2500);snap(a,'chatSticker',150)
     assert get(a)['seq']==before['seq'] and stats(a)['draws']==shots
     assert stats(q)['live']==1 and stats(q)['muted']==1
     for current,other in [(q,a),(a,q)]:
        old=stats(current)['sseCount']
        current.context.set_offline(True)
        try:
          until(current,"document.getElementById('link').textContent.includes('网络中断')",timeout=4200)
          until(other,"document.querySelector('.foe.offline')",timeout=6200)
          assert stats(other)['active']==0
          snap(other,'offline'+('B' if current==q else 'A'),20)
          other.wait_for_timeout(690)
        finally:current.context.set_offline(False)
        until(current,'sseCount>'+str(old),timeout=5000)
        until(other,"pcs.some(pc=>pc.connectionState==='connected')",timeout=15500)
        until(current,"pcs.some(pc=>pc.connectionState==='connected')",timeout=15500)
        current.wait_for_timeout(590)
        assert stats(q)['muted']==1
        assert all(stats(p)['active']==1 and stats(p)['asked']==1 and stats(p)['live']==1 and stats(p)['packets']>0 for p in [a,q])
        assert get(q)['selfHand']==before['selfHand'] and get(q)['seq']==before['seq']
        print('rejoined',stats(current),flush=True)
     hit(q,'voice');hit(q,'hang');hit(q,'close');hit(a,'voice');hit(a,'hang');hit(a,'close')
     for p in [a,q]:
       assert not [e for e in p.errors if 'ERR_INTERNET_DISCONNECTED' not in e],p.errors
     print('VOICE RECONNECT AND STICKERS PASS')
     (out/'reconnect.json').write_text(json.dumps(dict(synthetic=True,offlineTransitions=2,renegotiated=2,reacquiredTracks=0,preservedMute=True,preservedHand=True,chatNoDraw=True),indent=2),'utf8')
    except:
     for k,p in enumerate([a,q]):
       print(k,p.locator('body').inner_text()[:172],stats(p))
       snap(p,'rejoinFail'+str(k))
     raise
if __name__=='__main__':changes(sys.argv[1] if len(sys.argv)>1 else '.')
