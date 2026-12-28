/** Verify the actual release archive in an isolated directory, without .env or business services. */
import assert from 'node:assert/strict';
import http from 'node:http';
import net from 'node:net';
import { once } from 'node:events';
import { execFileSync, spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';

const archive=resolve(process.argv[2] || '/tmp/njuredcross-release.tar.gz');
const directory=await mkdtemp(join(tmpdir(),'njuredcross-release-test-'));
let server;
let webServer;
try {
  // Validate whitelist, duplicates and hashes before extracting any member.
  execFileSync('python3',['-c',`
import hashlib,json,sys,tarfile
from pathlib import Path,PurePosixPath
with tarfile.open(sys.argv[1],'r:gz') as archive:
 members=archive.getmembers()
 names=[entry.name for entry in members]
 assert len(set(names))==len(names), 'Duplicate archive paths'
 manifest=json.load(archive.extractfile('manifest.json'))
 assert set(names)==set(manifest['files'])|{'manifest.json'}, 'Manifest/member mismatch'
 for entry in members:
  path=PurePosixPath(entry.name)
  assert entry.isfile() and not path.is_absolute() and '..' not in path.parts, 'Unsafe archive entry'
  assert not any(part.startswith('.') for part in path.parts), 'Hidden archive entry'
  if entry.name=='manifest.json': continue
  allowed=entry.name in ('server.js','package.json','package-lock.json','web/release/web-runtime.tar.gz') or (entry.name.startswith('lib/') and entry.name.endswith('.js')) or (entry.name.startswith('public/') and not entry.name.endswith('README.md'))
  assert allowed, 'Non-runtime file in release'
  assert hashlib.sha256(archive.extractfile(entry).read()).hexdigest()==manifest['files'][entry.name], 'Hash mismatch'
 for entry in members:
  target=Path(sys.argv[2])/entry.name
  target.parent.mkdir(parents=True,exist_ok=True)
  target.write_bytes(archive.extractfile(entry).read())
`,archive,directory],{stdio:'inherit'});
  const manifest=JSON.parse(await readFile(join(directory,'manifest.json'),'utf8'));
  const expected=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();
  assert.equal(manifest.commit,expected,'Release does not match verified checkout');
  execFileSync('npm',['ci','--omit=dev','--ignore-scripts','--no-audit'],{cwd:directory,stdio:'inherit'});
  execFileSync(process.execPath,['--check',join(directory,'server.js')],{stdio:'inherit'});
  const require=createRequire(join(directory,'package.json'));
  for(const name of Object.keys(JSON.parse(await readFile(join(directory,'package.json'),'utf8')).dependencies))require(name);
  const png=await require('sharp')({create:{width:2,height:2,channels:3,background:'#fff'}}).png().toBuffer();
  assert.equal((await require('sharp')(png).metadata()).format,'png');
  assert.match(await require('qrcode').toDataURL('SYNTHETIC-RELEASE'),/^data:image\/png;base64,/);
  const workbook=new (require('exceljs').Workbook)();workbook.addWorksheet('Synthetic').addRow(['synthetic',1]);
  assert.ok((await workbook.xlsx.writeBuffer()).length>0);
  const {createStaticHandler,createAssetVersion,rewriteModuleUrls}=await import(pathToFileURL(join(directory,'lib/http/static.js')));
  const {createWebAssets,STYLE_BUNDLE_PATH,CONSOLE_STYLE_BUNDLE_PATH,EXTRA_STYLE_BUNDLE_PATH}=await import(pathToFileURL(join(directory,'lib/http/web-assets.js')));
  const releaseAssets=createWebAssets(join(directory,'public'));
  const expectedBundle=await releaseAssets.bundle('portal');
  const expectedConsoleBundle=await releaseAssets.bundle('console');
  // 首屏只等关键包；增强包同样随发布生成，只是不参与启动就绪判定。
  const expectedExtraBundle=await releaseAssets.bundle('portal','extra');
  const staticFile=createStaticHandler(join(directory,'public'));
  server=http.createServer((req,res)=>staticFile(req,res,new URL(req.url,'http://localhost')).catch(()=>{res.statusCode=500;res.end();}));
  server.listen(0,'127.0.0.1');await once(server,'listening');
  const base=`http://127.0.0.1:${server.address().port}`;
  const shell=await fetch(base+'/events');assert.equal(shell.status,200);
  assert.match(shell.headers.get('content-security-policy'),/script-src 'self'/);
  assert.equal(shell.headers.get('cache-control'),'no-store');
  const html=await shell.text();
  // JS modules are pinned to the shell's release token at delivery time, so
  // verify the deterministic transform instead of the raw source bytes.
  const releaseVersion=html.match(/data-asset-version="([0-9a-f]{16})"/)?.[1]||'';
  const expectedVersion=await createAssetVersion(join(directory,'public')).current();
  assert.equal(releaseVersion,expectedVersion,'Release shell must expose the current asset version');
  const entryAssets=[...html.matchAll(/(?:src|href)="(\/(?:app|styles|assets)\/[^"#]+)"/g)].map(match=>match[1]);
  assert.ok(entryAssets.length>0,'No startup assets');
  assert.ok(entryAssets.includes(`${STYLE_BUNDLE_PATH}?v=${expectedBundle.version}`),'Release shell must serve the generated stylesheet bundle');
  assert.ok(entryAssets.includes(`${EXTRA_STYLE_BUNDLE_PATH}?v=${expectedExtraBundle.version}`),'Release shell must serve the generated enhancement bundle');
  for(const asset of new Set(entryAssets)){
    const response=await fetch(base+asset);assert.equal(response.status,200,asset);
    const content=Buffer.from(await response.arrayBuffer());
    const path=new URL(asset,base).pathname;
    const expectedHash=path===STYLE_BUNDLE_PATH?createHash('sha256').update(expectedBundle.body).digest('hex'):path===EXTRA_STYLE_BUNDLE_PATH?createHash('sha256').update(expectedExtraBundle.body).digest('hex'):/\.(?:js|mjs)$/.test(path)?createHash('sha256').update(rewriteModuleUrls(await readFile(join(directory,'public'+path),'utf8'),expectedVersion)).digest('hex'):manifest.files['public'+path];
    assert.equal(createHash('sha256').update(content).digest('hex'),expectedHash,asset);
    if(path===STYLE_BUNDLE_PATH||path===EXTRA_STYLE_BUNDLE_PATH)assert.equal(response.headers.get('cache-control'),'public, max-age=31536000, immutable');
    if(response.headers.has('etag')){
      const cached=await fetch(base+asset,{headers:{'If-None-Match':response.headers.get('etag')}});
      assert.equal(cached.status,304,asset);assert.equal((await cached.arrayBuffer()).byteLength,0);
    }
  }
  // 管理端不是同一份样式：控制台 shell 必须拿到自己的 bundle，而不是门户那份。
  const consoleShell=await fetch(base+'/console/materials');assert.equal(consoleShell.status,200);
  const consoleHtml=await consoleShell.text();
  assert.ok(consoleHtml.includes(`${CONSOLE_STYLE_BUNDLE_PATH}?v=${expectedConsoleBundle.version}`),'Console shell must serve the console stylesheet bundle');
  assert.ok(!consoleHtml.includes(`${STYLE_BUNDLE_PATH}?v=`),'Console shell must not ship the portal bundle');
  const consoleAsset=await fetch(base+`${CONSOLE_STYLE_BUNDLE_PATH}?v=${expectedConsoleBundle.version}`);
  assert.equal(consoleAsset.status,200);
  assert.equal(createHash('sha256').update(Buffer.from(await consoleAsset.arrayBuffer())).digest('hex'),createHash('sha256').update(expectedConsoleBundle.body).digest('hex'));
  assert.equal(consoleAsset.headers.get('cache-control'),'public, max-age=31536000, immutable');
  assert.equal((await fetch(base+'/assets/missing-release.png')).status,404);
  // Next sibling (strangler) verification: only when the release actually carries
  // the standalone runtime blob. All native assertions above stay untouched.
  let webRuntime=null;
  if(manifest.files['web/release/web-runtime.tar.gz']){
    const webSummary=JSON.parse(execFileSync('python3',['-c',`
import json,sys,tarfile
from pathlib import Path,PurePosixPath
blob=Path(sys.argv[1]); dest=Path(sys.argv[2])
with tarfile.open(blob,'r:gz') as archive:
 members=archive.getmembers()
 assert len(members)<=20000, 'Too many web runtime entries'
 assert sum(m.size for m in members)<=512*1024*1024, 'Web runtime exceeds uncompressed limit'
 names=[m.name for m in members]
 assert len(set(names))==len(names), 'Duplicate web runtime paths'
 for m in members:
  path=PurePosixPath(m.name)
  assert m.isfile(), 'Web runtime entries must be regular files'
  assert not path.is_absolute() and '..' not in path.parts, 'Unsafe web runtime path'
 required={'web/server.js','web/package.json','web/.next/required-server-files.json'}
 assert required.issubset(set(names)), 'Web runtime is missing standalone entry files'
 static=sorted(n for n in names if n.startswith('web/.next/static/') and n.endswith(('.js','.css')))
 assert static, 'Web runtime is missing /_next/static client assets'
 for m in members:
  target=dest/m.name
  target.parent.mkdir(parents=True,exist_ok=True)
  target.write_bytes(archive.extractfile(m).read())
print(json.dumps({'entries':len(names),'static':static}))
`,join(directory,'web/release/web-runtime.tar.gz'),join(directory,'web-runtime')],{encoding:'utf8'}));
    execFileSync(process.execPath,['--check',join(directory,'web-runtime','web','server.js')],{stdio:'inherit'});
    // Boot the standalone sibling on a private ephemeral port and prove it serves
    // the hashed /_next/static assets byte-for-byte. Static chunks need no business
    // env; a sibling that cannot serve its own assets is a failed release.
    const probe=net.createServer();probe.listen(0,'127.0.0.1');await once(probe,'listening');
    const webPort=probe.address().port;await new Promise(done=>probe.close(done));
    webServer=spawn(process.execPath,['server.js'],{cwd:join(directory,'web-runtime','web'),env:{...process.env,PORT:String(webPort),HOSTNAME:'127.0.0.1',NODE_ENV:'production',NEXT_TELEMETRY_DISABLED:'1'},stdio:['ignore','pipe','pipe']});
    let webOutput='';
    webServer.stdout.on('data',chunk=>{webOutput+=chunk;});
    webServer.stderr.on('data',chunk=>{webOutput+=chunk;});
    webServer.on('error',error=>{webOutput+=String(error);});
    const asset=webRuntimeAssetPath(webSummary.static[0]);
    const deadline=Date.now()+30000;
    let assetResponse;
    while(Date.now()<deadline){
      if(webServer.exitCode!==null)throw new Error('Next standalone server exited during release verification: '+webOutput.slice(-2000));
      try{assetResponse=await fetch(`http://127.0.0.1:${webPort}${asset}`);if(assetResponse.status===200)break;}catch{/* not listening yet */}
      await new Promise(done=>setTimeout(done,500));
    }
    assert.ok(assetResponse&&assetResponse.status===200,'Next standalone server did not serve '+asset);
    assert.match(assetResponse.headers.get('cache-control')||'',/immutable/,'Next static assets must be immutable');
    const assetBody=Buffer.from(await assetResponse.arrayBuffer());
    assert.ok(assetBody.length>0,'Next static asset is empty');
    const archivedBody=await readFile(join(directory,'web-runtime',webSummary.static[0]));
    assert.equal(createHash('sha256').update(assetBody).digest('hex'),createHash('sha256').update(archivedBody).digest('hex'),'Served Next asset must match the packaged bytes');
    webRuntime={entries:webSummary.entries,staticAssets:webSummary.static.length,served:asset};
  }
  console.log(JSON.stringify({commit:manifest.commit,verifiedFiles:Object.keys(manifest.files).length,startupAssets:new Set(entryAssets).size,dependencies:'loaded',image:'encoded',qr:'encoded',spreadsheet:'encoded',...(webRuntime?{webRuntime}:{})}));
} finally {
  if(webServer){
    if(webServer.exitCode===null){
      webServer.kill('SIGTERM');
      await Promise.race([once(webServer,'exit'),new Promise(done=>setTimeout(done,5000))]);
      if(webServer.exitCode===null)webServer.kill('SIGKILL');
    }
  }
  if(server){server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
  await rm(directory,{recursive:true,force:true});
}

/** standalone tar paths (web/.next/static/…) map to the public /_next/static/… URLs. */
function webRuntimeAssetPath(name){
  return name.replace(/^web\/\.next\/static\//,'/_next/static/');
}
