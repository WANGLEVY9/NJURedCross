from pathlib import Path
import sys,subprocess as sp,json,time,os
sys.stdout.reconfigure(encoding="utf8")
dest=Path(sys.argv[1] if len(sys.argv)>1 else '.').resolve();root=Path('output')/('verified-edge' if os.environ.get('UNO_QA_BROWSER')=='msedge' else 'verified-ui');root.mkdir(exist_ok=True,parents=True)
checks=Path(__file__).resolve().parent
units={'style':'s','campus':'s','ritual':'s','toss':'s','mobile':'s','drag':'s','hands':'s','motion':'a','avatar':'a','voices':'a','multi':'a','rejoin':'a','rally':'a','polling':'a','area':'a','music':'s','speak':'s','stream':'a','hover':'s','portable':'s','launch':'a'}
units['startup']='a'
report={}
for u in sys.argv[2:] or units:
 t=time.monotonic();arg=dest/'南小红UNO-双击试玩.html' if units[u]=='s' else dest
 p=sp.run([sys.executable,'-B','-X','utf8',str(checks/(u+'.py')),str(arg)],capture_output=True,encoding='utf8',errors='replace',env={**os.environ,'PYTHONUTF8':'1'})
 logs=p.stdout+p.stderr
 (root/(u+'.txt')).write_text(logs,'utf8')
 info={'ok':p.returncode==0,'time':round(time.monotonic()-t,2)}
 (root/(u+'.json')).write_text(json.dumps(info),'utf8')
 print(u,info,logs.strip().splitlines()[-1][:110] if logs.strip() else '',flush=True)
 if p.returncode:print(logs[-480:],flush=True)
 report[u]=info
if not all(t['ok'] for t in report.values()):sys.exit(1)
