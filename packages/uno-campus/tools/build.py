"""Build an entirely local, single HTML game from the same frontend. Python 3.10+ stdlib."""
import base64,json,re,sys
from pathlib import Path
if hasattr(sys.stdout,'reconfigure'):sys.stdout.reconfigure(encoding='utf8')
base=Path(__file__).resolve().parents[1]
pub=base/'public'
def data(p):
    fmt={'.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp','.wav':'audio/wav','.mp3':'audio/mpeg'}[p.suffix]
    return 'data:'+fmt+';base64,'+base64.b64encode(p.read_bytes()).decode('ascii')
def bundle():
    # Resolve the same ESM graph as Node and the HTTP preview. The only
    # non-local entry is the identity facade of the native UNO modules.
    repo=base.parents[1]
    local=pub/'app/games/uno'
    native=repo/'public/app/games/uno'
    facade=repo/'packages/shared/src/uno.js'
    built=[];visited=set();visiting=set()
    named=r"""(?m)^import\s*\{([^}]+)\}\s*from\s*['"]([.\w/-]+\.js)['"]\s*;"""
    forward=r"""(?m)^export \* from ['"]([.\w/-]+\.js)['"];"""
    def collect(path):
        path=path.resolve()
        if path.parent not in (local,native) and path!=facade:
            raise RuntimeError(f'离线包不应引入此依赖：{path.name}')
        key=json.dumps(path.relative_to(repo).as_posix())
        if key in visited:return key
        if key in visiting:raise RuntimeError(f'循环依赖：{path.name}')
        visiting.add(key)
        text=path.read_text('utf-8')
        if path==facade or (path.parent==local and path.name in ('dice.js','poses.js','gameplay.js')):
            deps=re.findall(forward,text)
            if not deps or any(line.strip() and not line.startswith('//') for line in re.sub(forward,'',text).splitlines()):
                raise RuntimeError('共享 UNO 入口应只转发原生模块')
            exports=['modules['+collect(path.parent/dep)+']' for dep in deps]
            built.append('modules['+key+']=Object.assign({},'+','.join(exports)+');\n')
        else:
            def bind(match):
                dep=collect(path.parent/match[2])
                return 'const {'+match[1]+'}=modules['+dep+'];'
            text=re.sub(named,bind,text)
            exported=re.findall(r"""(?m)^export\s+(?:async\s+)?(?:class|function|const)\s+([\w$]+)""",text)
            if re.search(r'(?m)^(?:import\s|export (?!class |(?:async )?function |const ))',text):
                raise RuntimeError(path.name+' 有未转换的模块指令')
            text=re.sub('(?m)^export ', '',text)
            built.append('modules['+key+']=(()=>{\n'+text+'\nreturn {'+','.join(exported)+'};})();\n')
        visited.add(key)
        visiting.remove(key)
        return key
    entry=collect(local/'ui.js')
    return """'use strict';\n(()=>{const modules=Object.create(null);\n"""+''.join(built)+'modules['+entry+'].mountTable().catch(error=>{if(!document.getElementById("startup").dataset.error)throw error;});})();'

def audio_tail(files):
    # Do not make the JavaScript parser compile megabytes of audio strings
    # before it can show the cards. Audio stays local, byte for byte.
    blocks=[]
    for name in list(files):
        if not name.endswith(('.wav','.mp3')):continue
        if not re.fullmatch(r'[\w.-]+',name):raise ValueError('Invalid sound filename')
        blocks.append('<script type="application/octet-stream" data-audio="'+name+'">'+files.pop(name)+'</script>')
    ready="""globalThis.UNO_AUDIO_PENDING=new Promise(resolve=>{
 document.addEventListener('DOMContentLoaded',()=>{
   for(const node of document.querySelectorAll('script[data-audio]')){
     Object.defineProperty(globalThis.UNO_LOCAL_FILES,node.dataset.audio,{
       enumerable:true,get:()=>node.textContent
     });
   }
   delete globalThis.UNO_AUDIO_PENDING;
   resolve();
 },{once:true});
});\n"""
    return ready,'\n'.join(blocks)
def build(dest):
    assets=pub/'assets/uno'
    originals = sorted((base.parents[1]/'public/assets/uno').glob('*.webp'))
    if len(originals)!=59:
        raise RuntimeError('找不到主仓库原始牌图。请保留完整的仓库目录。')
    files={p.name:data(p) for p in sorted([*originals,*assets.iterdir()],key=lambda p:p.name) if p.suffix in ('.webp','.mp3','.wav')}
    for name in ['north.webp','nju.png','njurc.webp','honggege.webp']: files[name]=data(pub/'assets/workshop'/name)
    for p in sorted((pub/'assets/campus').glob('*.webp')): files[p.name]=data(p)
    credit=(assets/'audio-credits.txt').read_text('utf-8')
    contents=(pub/'index.html').read_text('utf-8')
    contents=re.sub(r'<link rel="(?:modulepreload|preload)" [^>]+>\n?','',contents)
    contents=contents.replace('src="/assets/campus/gege-09.webp"','src="'+files['gege-09.webp']+'"')
    guard=(pub/'app/games/uno/launch.js').read_text('utf8')
    if '</script' in guard.lower():raise RuntimeError('script boundary')
    contents=contents.replace('<script defer src="/app/games/uno/launch.js"></script>','<script>'+guard+'</script>')
    styles=re.findall(r'<link rel="stylesheet" href="/styles/([a-z-]+\.css)">',contents)
    css='\n'.join((pub/'styles'/name).read_text('utf8') for name in styles)
    for name in styles[1:]: contents=contents.replace('<link rel="stylesheet" href="/styles/'+name+'">','')
    css=re.sub(r'url\("/assets/workshop/([\w-]+\.(?:webp|png|svg))"\)',lambda m:'url("'+data(pub/'assets/workshop'/m[1])+'")',css)
    if 'url("/' in css:raise RuntimeError('有未嵌入的样式资源')
    contents=contents.replace('href="/assets/uno/avatar-xiaohong.webp"','href="'+files['avatar-xiaohong.webp']+'"')
    contents=contents.replace('<link rel="stylesheet" href="/styles/studio.css">','<style>'+css+'</style>')
    contents=contents.replace('<meta charset="utf-8">',"""<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data: blob:; style-src 'unsafe-inline'; media-src data: blob:; script-src 'unsafe-inline'; connect-src data:; base-uri 'none'; form-action 'none'">
<meta name="referrer" content="no-referrer">""")
    count=len(files)
    audio_ready,tail=audio_tail(files)
    js='globalThis.UNO_LOCAL_FILES='+json.dumps(files,separators=(',',':'))+';\n'+audio_ready
    js+='globalThis.UNO_CREDITS='+json.dumps(credit,ensure_ascii=False)+';\n'+bundle()
    if '</script' in js.lower():raise RuntimeError('script boundary')
    contents=contents.replace('<script type="module" src="/app/games/uno/bootstrap.js"></script>','<script>'+js+'</script>\n'+tail)
    assert 'UNO_LOCAL_FILES=' in contents and '南小红' in contents and '\ufffd' not in contents
    dest.write_text(contents,'utf-8',newline='\n')
    print('Offline build:',dest.name,round(dest.stat().st_size/2**20,2),'MiB,',count,'embedded assets + workshop textures')
if __name__=='__main__':
    build(Path(sys.argv[1]) if len(sys.argv)>1 else base/'南小红UNO-双击试玩.html')
