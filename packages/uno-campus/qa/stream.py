"""在本机服务的触屏视口上核对首次请求大小、解码长度与实际播放的语句。"""
from speak import PROBE,load_js
from mobile import *

def verify(folder):
    base=Path(folder).resolve()/'public'
    labels=load_js(base/'app/games/uno/voice-lines.js')
    result={}
    with game(folder=folder) as (b,url):
        p=bind(b.new_page(viewport={'width':390,'height':844},has_touch=True,is_mobile=True,device_scale_factor=2))
        p.add_init_script(PROBE)
        responseLog=[]
        def response(r):
            name=r.url.split('/')[-1]
            if name.endswith(('.mp3','.wav')):
                responseLog.append((name,r.status,int(r.headers.get('content-length',-1))))
        p.on('response',response)
        p.goto(url);p.wait_for_selector('#hand button')
        assert not responseLog,responseLog
        def listen(language,phrase,mode):
            clips=[t[0] for t in labels[language][phrase]]
            cond='a.len>15&&a.len<21' if mode=='key' else 'a.len>60'
            until(p,'__played.some(a=>'+cond+'&&'+json.dumps(clips)+'.some(o=>Math.abs(a.offset-o)<.00002))')
            actual=next(a for a in p.evaluate('window.__played') if a['len']>15 and any(abs(a['offset']-clip)<.00002 for clip in clips))
            return actual['len']
        def clear():p.evaluate('window.__played=[]')
        def tap(k):p.locator('[data-action="'+k+'"]:visible').last.tap(timeout=5000)
        tap('settings')
        for lang in ['zh','en']:
            clear()
            if lang=='zh':tap('testVoice')
            else:p.locator('[data-pack=en]').tap()
            duration=listen(lang,'加四','key')
            name='voice-'+lang+'.wav'
            requested=[(status,count) for f,status,count in responseLog if f==name]
            total=(base/'assets/uno'/name).stat().st_size
            assert len(requested)==1 and requested[0][0]==206,requested
            received=requested[0][1]
            assert 0<received<.30*total and abs((received-44)/48000-duration)<.001,(lang,received,total,duration)
            result[lang]=dict(keyBytes=received,fullBytes=total,keyDuration=round(duration,5),fraction=round(received/total,5))
        clear();tap('testVoice')
        listen('en','乌诺','key')
        assert not [f for f,status,n in responseLog if status==200 and f!='tabletop.wav'],responseLog
        p.select_option('#callMode','full')
        tap('close');clear()
        p.locator('#hand [data-card=c23]').tap(timeout=5500)
        listen('en','红反转','full')
        full=[count for name,s,count in responseLog if name=='voice-en.wav' and s==200]
        assert full==[result['en']['fullBytes']],responseLog
        assert not p.errors,p.errors
        result['observed']=responseLog
        # Before the next round, explicitly mute speech. The preference must
        # survive a refresh without any new speech-bank fetch.
        tap('settings');tap('calls')
        assert p.locator('#callToggle').get_attribute('aria-pressed')=='false'
        tap('close')
        responseLog=[]
        p.reload();p.wait_for_selector('#hand button');tap('settings')
        assert p.locator('#callMode').input_value()=='full'
        assert p.locator('[data-pack=en]').get_attribute('aria-pressed')=='true'
        assert p.locator('#callToggle').get_attribute('aria-pressed')=='false'
        p.wait_for_timeout(250)
        assert not any(n.startswith(('voice-','calls.')) for n,_,_ in responseLog),responseLog
        assert not p.errors,p.errors
        result['mutedReload']=responseLog
        # Delay only the first spoken file until three more moves have landed.
        # This is independent of the host CPU and connection speed.
        p.close()
        d=bind(b.new_page(viewport={'width':390,'height':844},has_touch=True,is_mobile=True,device_scale_factor=2))
        d.add_init_script(PROBE)
        d.add_init_script("""{
          const get=window.fetch.bind(window);
          const gate=new Promise(done=>{window.allowSpeech=done;});
          window.fetch=async (path,opts)=>{
            const response=await get(path,opts);
            if(String(path).endsWith('/voice-zh.wav')){
              window.held=true;
              await gate;
            }
            return response;
          };
        }""")
        d.goto(url);d.wait_for_selector('#hand button')
        d.evaluate("""()=>{
          const verb=document.querySelector('#verb');
          window.moves=[];
          new MutationObserver(()=>{
            const text=verb.innerText.trim();
            if(text&&moves.at(-1)!==text)moves.push(text);
          }).observe(verb,{childList:true,subtree:true,characterData:true});
        }""")
        d.locator('#hand [data-card=c23]').tap(timeout=5500)
        until(d,"window.held&&window.moves.at(-1)==='变色'",timeout=10500)
        assert d.evaluate('moves')==['反转','红 9','红 8','变色'],d.evaluate('moves')
        assert d.evaluate('__played.every(a=>a.len<15)')
        d.evaluate('allowSpeech()')
        until(d,'__played.some(a=>a.len>15)')
        d.wait_for_timeout(1170)
        heard=d.evaluate('__played.filter(a=>a.len>15).map(a=>a.offset)')
        assert len(heard)==1 and abs(heard[0]-labels['zh']['变色'][0][0])<.00002,heard
        result['delayedVoice']={'plays':d.evaluate('moves'),'spoken':['变色'],'offsets':heard}
        assert not d.errors,d.errors
        (out/'stream.json').write_text(json.dumps(result,indent=2,ensure_ascii=False),'utf8')
        print('STREAM PASS',result)

if __name__=='__main__':verify(sys.argv[1])
