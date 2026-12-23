import subprocess as sp,urllib.request as req,urllib.error,sys,time,socket,json,pathlib,os
sys.stdout.reconfigure(encoding='utf-8')
folder=pathlib.Path(sys.argv[1] if len(sys.argv)>1 else '.')
with socket.socket() as s:
 s.bind(('127.0.0.1',0));port=s.getsockname()[1]
url='http://127.0.0.1:'+str(port)+'/'
cli=['node','tools/launch.mjs','--no-open','--port='+str(port)]
pr=sp.run(cli+['--print-only'],cwd=folder,capture_output=True,timeout=6)
assert not pr.returncode and url in pr.stdout.decode('utf8')
p=sp.Popen(cli,cwd=folder,stdout=sp.PIPE,stderr=sp.PIPE)
try:
 for _ in range(72):
    assert p.poll() is None
    try:
      with req.urlopen(url+'local-info',timeout=1) as r:
         info=json.loads(r.read());assert info=={'app':'njurc-uno-local','scheme':'http','loopback':True}
      break
    except urllib.error.URLError:time.sleep(.08)
 else:raise TimeoutError('Local info')
 with req.urlopen(url) as r:assert '南小红 UNO' in r.read().decode('utf8')
 with req.urlopen(url+'invite.svg?room=AB23') as r:
    qr=r.read()
    assert b'<svg' in qr and b'<path' in qr and b'<script' not in qr and len(qr)>2000
    assert r.headers['Cache-Control']=='private,no-store'
    print('qrBytes',len(qr))
 pr=sp.run(cli,cwd=folder,capture_output=True,timeout=6)
 assert not pr.returncode and '已找到正在运行的本地牌桌' in pr.stdout.decode('utf8'),pr
 with req.urlopen(req.Request(url+'assets/uno/wutong.wav',headers={'Range':'bytes=0-10'})) as r:
    assert r.status==206 and r.read()[:4]==b'RIFF'
 print('reused, media OK')
finally:
 p.terminate()
 out,err=p.communicate(timeout=5)
 print(out.decode('utf8'),err.decode('utf8'))
 assert '关闭它会结束临时房间' in out.decode('utf8')
print('LAUNCH PASS')
