from take import *
probe="""window.pcs=[];window.tracks=[];window.micAsk=0;window.draws=0;window.sseCount=0;
const media=navigator.mediaDevices, mic=media.getUserMedia.bind(media);media.getUserMedia=(...args)=>{micAsk++;return mic(...args)};
const RC=window.RTCPeerConnection;window.RTCPeerConnection=class extends RC{
 constructor(...args){super(...args);pcs.push(this)}
 addTrack(t,...others){tracks.push(t);return super.addTrack(t,...others)}};
const E=window.EventSource;window.EventSource=class extends E{constructor(...args){super(...args);sseCount++}};
const gl=WebGL2RenderingContext.prototype,draw=gl.drawElements;gl.drawElements=function(...args){draws++;return draw.apply(this,args)};"""
def stats(p):
 return p.evaluate("""async()=>{let out={active:0,bytes:0,packets:0,live:0,muted:0,total:pcs.length,asked:micAsk,draws,sseCount,el:document.querySelectorAll('audio').length},seen=new Set();
 for(let pc of pcs){if(pc.connectionState!=='connected')continue;out.active++;
 let stats=await pc.getStats();stats.forEach(s=>{if(s.type==='inbound-rtp'&&s.kind==='audio'){out.bytes+=s.bytesReceived||0;out.packets+=s.packetsReceived||0}})}
 for(let tr of new Set(tracks)){if(tr.readyState==='live'){out.live++;if(!tr.enabled)out.muted++}}
 return out;}""")
def get(p):
 return p.evaluate("""async()=>{
 const {roomId:r,seat:s,token:t}=JSON.parse(sessionStorage.getItem('wutong-uno.v1.room'));
 return (await fetch('/api/games/uno/rooms/'+r+'/state?seat='+s+'&token='+t)).json()}""")
def open_table(p,url):
 # Separate cold document/graphics startup from the budget of the first click.
 # A static toolbar can exist before either the hand or its listeners are ready.
 start=time.monotonic()
 p.goto(url)
 p.wait_for_selector('#app[data-graphics]:not([inert]) #hand button')
 print('First playable hand (ms)',round(1000*(time.monotonic()-start)),flush=True)

def seat(b,url,name,w,h,code='',mobile=False,denied=False):
 c=b.new_context(viewport={'width':w,'height':h},device_scale_factor=1,has_touch=mobile,is_mobile=mobile)
 c.add_init_script(probe)
 if denied:c.add_init_script("Object.defineProperty(navigator.mediaDevices,'getUserMedia',{value:()=>Promise.reject(new DOMException('denied', 'NotAllowedError'))})")
 p=bind(c.new_page())
 p.set_default_timeout(8500)
 open_table(p,url+('?room='+code if code else ''))
 if not code:hit(p,'friends')
 p.fill('#name',name)
 if code:p.locator('#joinForm button').click()
 else:hit(p,'create')
 p.wait_for_selector('[data-page=lobby][open]')
 assert stats(p)['asked']==0
 return p
def startmic(p):
 hit(p,'voice')
 hit(p,'startVoice')
 p.wait_for_selector('[data-action=mute]',timeout=6500)
 hit(p,'close')
def vote(p):
  if p.locator('#sheet[open]').count()==0:hit(p,'results')
  hit(p,'rematch')
def actnext(p,v):
    assert v['myTurn']
    if v['canCallUno']:
       hit(p,'uno')
    elif v['legal']:
       card=next((i for i in v['selfHand'] if i['id'] in v['legal'] and i['kind'] in ['wild4','reverse','draw2','skip']),None)
       cid=card['id'] if card else v['legal'][0]
       p.locator('[data-card="'+cid+'"]').click()
       face=next(c for c in v['selfHand'] if c['id']==cid)
       if face['kind'] in ['wild','wild4']:p.locator('[data-color="b"]').click()
    elif v['drewCard']:hit(p,'pass')
    else:hit(p,'draw')
def main(folder='.'):
 with game(folder=folder) as (b,url):
    p=seat(b,url,'星云',1024,680)
    code=p.locator('.roomCode strong').inner_text();print('lobby created',len(code))
    p.locator('#roomLevel').select_option('hard')
    p.wait_for_timeout(165);p.locator('#roomProfile').select_option('duel');p.wait_for_timeout(190)
    q=seat(b,url,'小溪',390,844,code,True)
    r=seat(b,url,'阿果',667,320,code,True)
    s=seat(b,url,'夏天',810,560,code)
    ps=[p,q,r,s]
    try:
     views=[get(pp) for pp in ps]
     assert all(len(v['seats'])==4 and v['difficulty']=='hard' and v['profile']=='duel' for v in views),[v['difficulty'] for v in views]
     shot(p,'lobby');shot(q,'lobbyM');shot(r,'lobbyS')
     hit(p,'record');p.fill('#chatText','晚好，各位！');p.locator('#chatForm button').click();hit(p,'close')
     hit(q,'record');q.get_by_text('晚好，各位！',exact=False).first.wait_for(timeout=3000);hit(q,'close')
     for pp in [s,p,q,r]:startmic(pp)
     endtime=time.time()+21
     while time.time()<endtime:
       got=[stats(pp) for pp in ps]
       if all(m['active']==3 and m['packets']>0 for m in got):break
       p.wait_for_timeout(370)
     print('live',got)
     assert all(m['active']==3 and m['el']==3 and m['live']==1 for m in got)
     p.wait_for_timeout(520)
     again=[stats(pp) for pp in ps]
     assert all(new['packets']>first['packets'] for first,new in zip(got,again))
     hit(r,'voice');hit(r,'mute');assert stats(r)['muted']==1;hit(r,'mute');assert stats(r)['muted']==0
     hit(r,'mixer');r.wait_for_selector('.uno-mixer[open]');shot(r,'mixer667')
     assert r.locator('.uno-mixer input').count()==3
     slider=r.locator('.uno-mixer input').first
     slider.fill('33');assert slider.locator('+output').inner_text()=='33%'
     r.locator('.uno-mixer div button').first.click()
     assert r.evaluate("[...document.querySelectorAll('audio')].some(a=>a.muted)")
     r.locator('.uno-mixer div button').first.click();r.locator('.uno-mixer>button').click();hit(r,'close')
     hit(p,'startRoom')
     for pp in ps:pp.wait_for_selector('#app[data-phase=playing] .uno-card--button')
     shot(q,'multiPhone');shot(r,'multiSmall')
     vs=[get(pp) for pp in ps]
     assert all('drawPile' not in v and 'players' not in v and 'rngState' not in v and 'pendingChallenge' not in v and not any('hand' in t or 'token' in t for t in v['seats']) for v in vs)
     assert len(set(c['id'] for v in vs for c in v['selfHand']))==28
     hit(p,'record');p.fill('#chatText','这个牌桌真好玩！');p.locator('#chatForm button').click()
     p.wait_for_timeout(580);hit(p,'close')
     quiet=[stats(pp)['draws'] for pp in ps]
     hit(p,'record');p.fill('#chatText','轮到你了。');p.locator('#chatForm button').click()
     p.wait_for_timeout(630);hit(p,'close')
     assert [stats(pp)['draws'] for pp in ps]==quiet,'chat triggered animation'
     count=0;eventset=set()
     for j in range(16):
        snap=get(p)
        if snap['phase']!='playing':break
        curr=ps[snap['turn']]
        ac=get(curr)
        assert ac['seq']==snap['seq']
        actnext(curr,ac)
        deadline=time.time()+3
        while time.time()<deadline:
            nxt=get(p)
            if nxt['seq']==ac['seq']+1:break
            p.wait_for_timeout(100)
        assert nxt['seq']==ac['seq']+1,(j,ac['turn'],ac['seq'],nxt['seq'])
        eventset.add(nxt['event'].get('kind') or nxt['event']['type']);count+=1
        if j==3:shot(p,'friendsPlay')
     print('actions',count,eventset)
     assert all(stats(pp)['active']==3 for pp in ps)
     hit(q,'voice');hit(q,'hang')
     q.wait_for_timeout(405)
     assert stats(q)['live']==0 and stats(q)['el']==0
     assert stats(p)['active']==2
     hit(q,'close')
     q.reload();q.wait_for_selector('#app[data-phase=playing] #mic:visible')
     assert get(q)['seat']==1 and stats(q)['asked']==0
     hit(r,'menu');hit(r,'leaveAsk');hit(r,'leave')
     r.wait_for_selector('#social:visible');assert stats(r)['live']==0
     assert get(p)['seats'][2]['kind']=='ai'
     for pp in [s,p]:hit(pp,'voice');hit(pp,'hang');hit(pp,'close')
     assert all(stats(pp)['live']==0 for pp in ps)
     assert not any(pp.errors for pp in ps)
     print('ALL ROOMS PASS')
     report=dict(synthetic=True,before=got,after=again,actions=count,kinds=sorted(eventset),chatNoDraw=True,seatsVisible=4,disconnectCleanup=True)
     (out/'rtc-test.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),'utf8')
    except:
     for k,pp in enumerate(ps):
        try:
         print('failure',k,pp.locator('body').inner_text()[:122],stats(pp));shot(pp,'failroom'+str(k),0)
        except:pass
     raise
if __name__=='__main__':main(sys.argv[1] if len(sys.argv)>1 else '.')
