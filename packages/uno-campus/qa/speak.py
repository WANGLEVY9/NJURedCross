"""验证浏览器真正请求和播放的音库、分段、语言偏好及窄屏音量操作。"""
from mobile import *
import wave
PROBE="""window.__played=[];
const C=window.AudioContext;
window.AudioContext=class extends C {
 createBufferSource(){
    const n=super.createBufferSource(),start=n.start.bind(n);
    n.start=(when=0,offset=0,dur=0)=>{
      __played.push({len:n.buffer.duration,offset,dur,time:performance.now(),delay:Math.max(0,when-this.currentTime),pack:document.querySelector('[data-pack][aria-pressed="true"]')?.dataset.pack});
      return dur?start(when,offset,dur):start(when,offset);
    };
    return n;
 }
}"""
def load_js(path):
    return json.JSONDecoder().raw_decode(path.read_text('utf8').split(' = ',1)[1].strip())[0]
def verify(file):
    root=Path(file).resolve().parent
    libs=root/'public/app/games/uno'
    banks=load_js(libs/'voice-lines.js')
    banks['classic']={k:[t] for k,t in load_js(libs/'clips.js').items()}
    banks['fx']={k:[t] for k,t in load_js(libs/'foley-bank.js').items()}
    lengths={}
    for code,name in [('en','voice-en'),('zh','voice-zh'),('classic','calls'),('fx','tabletop')]:
        with wave.open(str(root/'public/assets/uno'/(name+'.wav'))) as sound:
            lengths[code]=sound.getnframes()/sound.getframerate()
    def ids(starts):
        heard=[]
        for a in starts:
            family=next(k for k,l in lengths.items() if abs(l-a['len'])<.001)
            key,variant=next((k,j) for k,v in banks[family].items() for j,r in enumerate(v) if abs(a['offset']-r[0])<.00001 and abs(a['dur']-r[1])<.00001)
            heard.append((family,key,variant))
        return heard
    with game(file=file) as (b,url):
        p=bind(b.new_page(viewport={'width':1280,'height':720},device_scale_factor=1))
        p.add_init_script(PROBE)
        p.goto(url);p.wait_for_selector('#hand button')
        def select(k):p.locator('[data-pack="'+k+'"]').click()
        def clear():p.evaluate('window.__played=[]')
        def played():return ids(p.evaluate('window.__played'))
        def words():return [(f,k) for f,k,i in played() if f!='fx']
        def expect(language,phrase):
            known=[t[0] for t in banks[language][phrase]]
            until(p,'__played.some(a=>Math.abs(a.len-'+str(lengths[language])+')<.001&&'+json.dumps(known)+'.some(o=>Math.abs(a.offset-o)<.00002))')
        hit(p,'settings')
        assert p.locator('[data-pack=zh]').get_attribute('aria-pressed')=='true'
        assert p.locator('#callMode').input_value()=='key'
        assert p.locator('#callToggle').get_attribute('aria-pressed')=='true'
        hit(p,'testVoice');expect('zh','加四')
        clear();select('en');expect('en','加四')
        snap(p,'english1280',120)
        hit(p,'testVoice');expect('en','乌诺')
        hit(p,'testVoice');expect('en','红反转')
        select('classic');expect('classic','加四')
        assert not p.locator('#callModes').is_visible()
        # A late decode must never bring a different language back.
        clear()
        for code in ['zh','classic','en']:select(code)
        # Choosing a pack and pressing Preview are two separate actions.
        # Observe the new pack's first preview even when decoding takes longer.
        expect('en','加四')
        for event in p.evaluate('window.__played'):
            language,key,variant=ids([event])[0]
            assert language=='fx' or event.get('pack')==language,(language,event)
        clear();hit(p,'testVoice');expect('en','乌诺')
        p.wait_for_timeout(280)
        assert words()==[('en','乌诺')],words()
        sizes={}
        for w,h in [(320,568),(360,640),(390,844),(667,320),(844,390),(768,1024),(1180,744)]:
            target(p,w,h)
            p.locator('[data-pack=en]').scroll_into_view_if_needed()
            dims=p.locator('#panel').evaluate("""el=>({
              overflow:Math.max(0,el.scrollWidth-el.clientWidth),
              packed:[...el.querySelectorAll('.voicePack,.hearLine,.switch')].filter(n=>n.clientWidth<n.scrollWidth-1).map(n=>n.innerText),
              targets:[...el.querySelectorAll('.voicePack')].map(n=>[n.offsetWidth,n.offsetHeight])
            })""")
            assert not dims['packed'] and dims['overflow']<2,(w,dims)
            assert all(ht>=40 and width>=65 for width,ht in dims['targets']),(w,dims)
            sizes[w]=dims;snap(p,'english'+str(w),75)
        p.locator('[data-volume=call]').fill('32')
        assert p.locator('[data-volume=call]+output').inner_text()=='32%'
        p.select_option('#callMode','full')
        hit(p,'calls');hit(p,'close');p.reload();p.wait_for_selector('#hand button')
        hit(p,'settings')
        assert p.locator('[data-pack=en]').get_attribute('aria-pressed')=='true'
        assert p.locator('#callToggle').get_attribute('aria-pressed')=='false'
        assert p.locator('#callMode').input_value()=='full'
        assert p.locator('[data-volume=call]').input_value()=='32'
        hit(p,'calls');hit(p,'close');clear()
        p.locator('[data-card=c23]').click();expect('en','红反转')
        heard=played()
        assert words()==[('en','红反转')],heard
        assert len([k for f,k,i in heard if k.startswith('place')])==1
        assert all(any(k.startswith(n) for f,k,i in heard) for n in ('reverseA','reverseB','lift'))
        pick(p,'finish');clear();hit(p,'uno');expect('en','乌诺')
        p.wait_for_timeout(750)
        p.locator('[data-card=c47]').click();expect('en','绿反转');expect('en','还剩一张')
        p.locator('[data-card=c31]').click();expect('en','绿3');expect('en','你赢了')
        full=words()
        assert full==[('en',k) for k in ['乌诺','绿反转','还剩一张','绿3','你赢了']],full
        p.wait_for_selector('[data-page=results][open]');hit(p,'close')
        hit(p,'settings');p.select_option('#callMode','key');hit(p,'close')
        pick(p,'finish');clear();hit(p,'uno');expect('en','乌诺')
        p.wait_for_timeout(770)
        p.locator('[data-card=c47]').click();expect('en','反转')
        p.wait_for_timeout(920);p.locator('[data-card=c31]').click()
        expect('en','你赢了');brief=words()
        assert brief==[('en',k) for k in ['乌诺','反转','你赢了']],brief
        p.wait_for_selector('[data-page=results][open]');hit(p,'close')
        for preset,result in [('red','质疑成功'),('blue','质疑失败')]:
            pick(p,preset);clear();hit(p,'challenge');hit(p,'doChallenge');expect('en',result)
            assert sum(k.startswith('slip') for f,k,i in played())==(4 if preset=='red' else 6)
        pick(p,'special');clear()
        p.locator('[data-card=c106]').click()
        assert not words()
        p.locator('[data-color=g]').click()
        expect('en','加四')
        assert ('fx','four',0) in played()
        pick(p,'choice');clear()
        p.locator('[data-card=c100]').click();expect('en','禁止')
        assert ('fx','skip',0) in played()
        pick(p,'special');hit(p,'settings')
        p.locator('[data-volume=call]').fill('0')
        p.locator('[data-volume=sfx]').fill('0')
        hit(p,'close');clear()
        p.locator('[data-card=c21]').click()
        p.wait_for_timeout(510)
        assert not played(),played()
        assert not p.errors,p.errors
        audit=dict(lengths=lengths,settings=sizes,reverse=heard,full=full,brief=brief,muted=played())
        (out/'speech.json').write_text(json.dumps(audit,indent=2,ensure_ascii=False),'utf8')
        print('VOICE PASS',full,brief,'no overlap in',list(sizes))
if __name__=='__main__':verify(sys.argv[1])
