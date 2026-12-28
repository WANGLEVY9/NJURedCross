from take import *
def test_file(path=None):
    path=path or next(Path('.').glob('*.html'))
    with game(file=path) as (b,url):
        p=bind(b.new_page(viewport={'width':1270,'height':770},device_scale_factor=1))
        p.add_init_script("""window.firstTable=null;requestAnimationFrame(function frame(){
          const app=document.querySelector('#app');
          if(!app || !app.offsetWidth || getComputedStyle(app).visibility==='hidden' || +getComputedStyle(app).opacity===0){
            requestAnimationFrame(frame);return;
          }
          window.firstTable={
            interactive:!app.inert && !!app.querySelector('#sound svg'),
            count:app.querySelectorAll('#hand button').length,
            ready:[...app.querySelectorAll('#hand img,#topCard,#deckBack,#portrait,#foes .avatar img')]
              .every(img=>img.complete && img.naturalWidth>0)
          };
        });""")
        p.add_init_script("""window.audios=[];const C=window.AudioContext;window.AudioContext=class extends C{
        constructor(...a){super(...a);audios.push(this)}
        createBufferSource(){const n=super.createBufferSource(),start=n.start.bind(n);n.start=(...args)=>{window.sources=window.sources||[];sources.push([n.buffer?.duration,n.loop,args[1]||0,args[2]||0]);start(...args)};return n}
        }""")
        seen=[]
        p.on('request',lambda r:seen.append(r.url[:90]) if r.url.startswith(('http:','https:')) else None)
        p.goto(url)
        p.wait_for_selector('.uno-card--button')
        # Inspect only the first visible frame, even on a slow compositor.
        until(p,'window.firstTable != null')
        first=p.evaluate('window.firstTable')
        assert first==dict(interactive=True,count=7,ready=True),first
        assert p.locator('#hand button').count()==7
        assert p.locator('.is-playable').count()==3
        p.locator('#app[data-graphics=webgl2]').wait_for()
        assert p.evaluate("document.images.length>=22 && [...document.images].every(x=>!!x.naturalWidth||!x.src)")
        shot(p,'portable')
        hit(p,'music');until(p,'window.sources?.some(e=>e[0]>42&&e[1]===true)',timeout=6500)
        print('music',p.evaluate('window.sources'))
        hit(p,'settings');hit(p,'testVoice')
        until(p,"window.sources?.some(e=>e[0]>53&&e[3]>0)",timeout=7000)
        print('speech',p.evaluate('window.sources.at(-1)'))
        inp=p.locator('[data-volume=bgm]');inp.fill('37');assert inp.locator('+ output').inner_text()=='37%'
        hit(p,'credits');shot(p,'club')
        assert 'Kevin MacLeod' in p.locator('#license').text_content()
        hit(p,'close');hit(p,'friends');assert '单文件' in p.locator('#panel').inner_text();hit(p,'close')
        p.locator('[data-card=c106]').click()
        assert p.locator('.swatch').count()==4
        p.locator('[data-color="b"]').click()
        shot(p,'plus4',475)
        assert '蓝' in p.locator('#colorChip').inner_text()
        until(p,'document.querySelectorAll("#hand button").length===6')
        pick(p,'finish');hit(p,'uno')
        assert p.locator('#uno').is_hidden()
        p.locator('#hand button').first.click()
        shot(p,'reversal',416)
        assert p.locator('#hand button').count()==1
        p.locator('#hand button').first.click();p.wait_for_selector('[data-page=results][open]')
        shot(p,'done')
        hit(p,'again')
        assert p.locator('#hand button').count()==7 and '第 2 局' in p.locator('#mode').inner_text()
        p.reload();p.wait_for_selector('#hand button');assert '第 2 局' in p.locator('#mode').inner_text()
        assert not seen and not p.errors,(seen,p.errors)
        print('PORTABLE OK, no HTTP requests, speech, music, gestures and rematch.')
        print('Warnings',p.warnings[:3])
if __name__=='__main__':test_file(sys.argv[1] if len(sys.argv)>1 else None)
