from pathlib import Path
import os,sys,subprocess as sp,time,json,contextlib,traceback,urllib.request,socket
from playwright.sync_api import sync_playwright
sys.stdout.reconfigure(encoding='utf8')
out=Path('output/play')
out.mkdir(exist_ok=True,parents=True)
@contextlib.contextmanager
def game(args=(),folder='.',file=None,play=True,more_env=None):
    if file is None:
        cli=socket.socket();cli.bind(('127.0.0.1',0));port=cli.getsockname()[1];cli.close()
        url='http://127.0.0.1:'+str(port)+'/'
        server=sp.Popen(['node','server.mjs','--port='+str(port)],cwd=folder,stdout=sp.PIPE,stderr=sp.PIPE,env={**os.environ,'NODE_OPTIONS':'',**(more_env or {})})
        for _ in range(65):
            if server.poll()!=None:raise RuntimeError(server.stderr.read().decode('utf8'))
            try:
                with urllib.request.urlopen(url+'local-info',timeout=1) as r:
                    if r.status==200:break
            except Exception:time.sleep(.095)
    else:url=Path(file).resolve().as_uri();server=None
    try:
        with sync_playwright() as pw:
            channel = 'msedge' if os.environ.get('UNO_QA_BROWSER')=='msedge' else 'chrome'
            b=pw.chromium.launch(channel=channel,headless=True,args=['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream','--disable-background-networking','--enable-unsafe-swiftshader',*args])
            try:yield b,url
            finally:b.close()
    finally:
        if server:server.terminate();server.wait(timeout=6)
def bind(p):
    p.set_default_timeout(5700)
    p.errors=[];p.warnings=[]
    p.on('pageerror',lambda e:(p.errors.append(str(e)),print('ERR',e.stack[:390])))
    p.on('console',lambda m:(p.errors.append(m.text[:260]),print('console',m.text[:280])) if m.type=='error' else p.warnings.append(m.text[:170]) if m.type=='warning' else None)
    p.on('response',lambda r:print('HTTP',r.status,r.url.split('?')[0][:95]) if r.status>=400 else None)
    return p
def shot(p,k,wait=210):
    p.wait_for_timeout(wait)
    p.screenshot(path=out/(k+'.png'),timeout=7000)
def info(p):
    return p.evaluate("""()=>({visible:[innerWidth,innerHeight],state:document.querySelector('#app').dataset,faces:document.querySelectorAll('.uno-card--button').length,active:document.querySelectorAll('.is-playable').length,graphics:document.querySelector('#scene')?.width,
       overflow:[...document.querySelectorAll('strong,button,#verb,#origin,#effect,#turn,#hint,label,h1,.under,#mode,#colorChip,.details>span,#footnote')].filter(b=>b.clientWidth>0&&b.clientWidth<b.scrollWidth-2).map(b=>[b.id||b.className,b.textContent,b.clientWidth,b.scrollWidth]),
       qs:['#hand','#piles','#turn','#actions','#shelf'].map(k=>{let b=document.querySelector(k).getBoundingClientRect();return [k,...[b.x,b.y,b.width,b.height].map(Math.round)]})})""")
def until(p,s,timeout=6000):
    deadline=time.time()+timeout/1000
    while time.time()<deadline:
        if p.evaluate(s):return True
        p.wait_for_timeout(50)
    raise AssertionError(s+' timeout')
