"""Build the offline Boai table locally with Python 3.10+."""
import re,base64,html
from pathlib import Path
ROOT=Path(__file__).resolve().parent
PUB=ROOT/'public'

def assets(s):
 def url(m):
  f=PUB/'assets'/m[1]
  mime={'.ttf':'font/ttf','.webp':'image/webp'}[f.suffix]
  return 'data:'+mime+';base64,'+base64.b64encode(f.read_bytes()).decode()
 return re.sub(r"/assets/([a-z0-9_]+\.(?:webp|ttf))",url,s)
def doubleclick(path):
 buf=['"use strict"\n']
 modules={}
 def bundle(src):
  src=src.resolve()
  assert src.is_relative_to(PUB)
  if src in modules:return modules[src]
  f=src.read_text(encoding='utf-8')
  if f.startswith('/* global '): f=f.split('\n',1)[1]
  def inc(m):
   dep=bundle(src.parent/m[2])
   imported=m[1].replace(' as ',':')
   return 'const {'+imported+'}='+dep+';'
  f=re.sub(r"(?m)^import\s*\{([^}]+)\}\s*from\s*['\x22]([^'\x22]+)['\x22];?",inc,f)
  exports=re.findall(r'(?m)^export (?:async )?(?:function|class|const|let|var)\s+(\w+)',f)
  for row in re.findall(r'(?m)^export\s*\{([^}]+)\}',f):exports.extend(t.strip()for t in row.split(',')if t.strip())
  f=re.sub(r'(?m)^export\s*\{[^}]+\};?',r'',f)
  f=re.sub(r'(?m)^export default .*$',r'',f)
  f=re.sub(r'(?m)^export ',r'',f)
  assert not re.search(r'^(?:export|import) ',f,flags=re.M),src
  key='mod'+str(len(modules))
  modules[src]=key
  buf.append('// '+src.relative_to(PUB).as_posix()+'\nconst '+key+'=(()=>{\n'+f+'\nreturn{'+','.join(exports)+'}\n})();\n')
  return key
 sym=bundle(PUB/'app/portal/pages/boai.js')
 buf.append('document.body.append('+sym+'.loadBoaiPage().node);\n')
 styles='\n'.join((PUB/'styles'/p).read_text(encoding='utf8')for p in ['base.css','boai.css'])
 js=assets('\n'.join(buf)).replace('</script','<\\/script')
 page=(PUB/'index.html').read_text(encoding='utf8')
 license=(PUB/'assets/brush-OFL.txt').read_text(encoding='utf8')
 page=re.sub(r'<link rel="stylesheet".*?</head>',lambda m:'<style data-boai-style>\n'+assets(styles)+'\n</style></head>',page)
 page=page.replace('<script type="module" src="/start.js"></script>','<template id="font-license">'+html.escape(license)+'</template><script>\n'+js+'\n</script>')
 assert not re.search('(?:href|src)="/',page)
 assert '\ufffd' not in page and '博爱之城' in page
 path.write_text(page,encoding='utf-8',newline='\n')

if __name__=='__main__':
 doubleclick(ROOT/'play.html')
