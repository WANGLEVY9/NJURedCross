/* global URL, console, process, TextEncoder */
// 台式机运行的独立房间服务，只有选择的网卡和本目录内的公开资源可用。
import { createServer } from 'node:http';
import { readFile, readdir } from 'node:fs/promises';
import { networkInterfaces } from 'node:os';
import { createInterface } from 'node:readline/promises';
import { spawn } from 'node:child_process';
import { extname } from 'node:path';
import { handleBoaiRequest } from './lib/games/boai-room.mjs';
import { inviteSvg } from './lib/invitation.js';
import { json } from './lib/http/response.js';
import { observer } from '../../lib/observability.js';
import { clientTelemetry } from '../../lib/client-telemetry.js';

const telemetry = process.env.PLATFORM_TELEMETRY === 'true' ||
  (process.env.NODE_ENV === 'production' && process.env.PLATFORM_TELEMETRY !== 'false');
// Separate from game traffic. Enough for seven seats behind one address.
const reports = new Map();
function limitReports(req) {
  const minute = Math.floor(Date.now()/60000);
  const ip = req.socket.remoteAddress;
  if (reports.get(ip)?.minute !== minute) {
    for (const [key,slot] of reports) if (slot.minute !== minute) reports.delete(key);
    if (reports.size >= 512) throw Object.assign(new Error(),{statusCode:429});
    reports.set(ip,{minute,count:0});
  }
  if (++reports.get(ip).count > 160) throw Object.assign(new Error(),{statusCode:429});
}
const ips=[...new Set(Object.values(networkInterfaces()).flat().filter(e=>!e.internal && e.family==='IPv4' && /^(?:10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.)/.test(e.address)).map(e=>e.address))];
const argv=process.argv.slice(2);
const opt=key=>argv.find(a=>a.startsWith('--'+key+'='))?.slice(key.length+3);
const open=argv.includes('--open')&&process.env.BOAI_OPEN_BROWSER!=='0';
let host=opt('bind')||'127.0.0.1';
if(argv.includes('--choose')) {
  console.log('博爱之城 · 三献行动　|　联机对局\n');
  console.log('  0　仅这台电脑');
  ips.forEach((ip,i)=>console.log('  '+(i+1)+'　'+ip));
  console.log(ips.length?'请选与手机同一 Wi-Fi 的网卡。只在信任的局域网中使用。':'未找到局域网地址，可使用本机模式。');
  const io=createInterface({input:process.stdin,output:process.stdout});
  let i;
  for (;;) {
    const reply=(await io.question('选择序号并回车，直接回车仅限本机　')).trim();
    i=Number(reply);
    if(Number.isInteger(i)&&i>=0&&i<=ips.length)break;
    console.log('请输入列表中显示的序号。');
  }
  io.close();host=i===0?'127.0.0.1':ips[i-1];
}
if(host!=='127.0.0.1'&&!ips.includes(host))throw new Error('请选择当前有效的本机或局域网地址。');
const port=Number(opt('port')||0);
if(port!==0 && (!Number.isInteger(port)||port<1024||port>65535))throw new Error('端口范围为 1024 至 65535。');
const headers={
  'Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; form-action 'self'; object-src 'none'; frame-ancestors 'none'",
  'Referrer-Policy':'no-referrer','Permissions-Policy':'camera=(), microphone=(), geolocation=()',
  'X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Cache-Control':'no-store'
};
const types={'.css':'text/css; charset=utf-8','.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.woff2':'font/woff2','.ttf':'font/ttf','.webp':'image/webp','.svg':'image/svg+xml','.txt':'text/plain; charset=utf-8'};
const assets=new Map();
async function collect(dir,key='/'){
  for(const f of await readdir(dir,{withFileTypes:true})){
    const url=new URL(encodeURIComponent(f.name)+(f.isDirectory()?'/':''),dir);
    const type=types[extname(f.name)];
    if(f.isDirectory())await collect(url,key+f.name+'/');
    if(f.isFile()&&type) assets.set(key+f.name,{url,type});
  }
}
await collect(new URL('./public/',import.meta.url));
// Only these browser dependencies are public. Never walk the platform's web root.
const shared = new URL('../../public/app/',import.meta.url);
for (const name of ['core/api.js','core/public-read-cache.js','core/upload-retry.js',
  'core/abort-signals.js','core/telemetry.js','shared/telemetry-route.js']) {
  const path = name === 'core/telemetry.js' ? 'platform/telemetry.js' : name;
  assets.set('/app/'+path,{url:new URL(name,shared),type:types['.js']});
}
if (telemetry) {
  const index=assets.get('/index.html');
  const source=await readFile(index.url,'utf8');
  index.body=new TextEncoder().encode(source.replace('<html ', '<html data-telemetry '));
}
let origin,authority;
async function route(req,res) {
  function fail(status,msg){
    if(res.headersSent){res.destroy();return;}
    res.writeHead(status,{...headers,'Content-Type':'application/json; charset=utf-8'});
    res.end(JSON.stringify({ok:false,message:msg}));
  }
  if(req.headers.host!==authority|| (req.headers.origin&&req.headers.origin!==origin) ||
     (req.headers['sec-fetch-site']==='cross-site' && req.headers['sec-fetch-mode']!=='navigate'))return fail(403,'请从当前牌桌进入。');
  const url=new URL(req.url,origin);
  if(url.origin!==origin)return fail(403,'来源不符。');
  if(url.pathname.startsWith('/api/')){
    if(req.method==='POST'&&req.headers['content-type']?.split(';')[0]!=='application/json')return fail(415,'请求格式错误。');
    if (telemetry && url.pathname==='/api/telemetry/client') {
      if (Number(req.headers['content-length'])>2048) return fail(413,'请求内容过长。');
      return clientTelemetry(req,res,{json,limit:limitReports});
    }
    if(!await handleBoaiRequest(req,res,url))fail(404,'房间请求无效。');
    return;
  }
  if(!['GET','HEAD'].includes(req.method))return fail(405,'仅支持读取。');
  if(url.pathname==='/invite.svg'){
    const code=url.searchParams.get('room');
    if(!/^[A-HJ-NP-Z2-9]{4}$/.test(code))return fail(400,'房间码格式错误。');
    res.writeHead(200,{...headers,'Content-Type':'image/svg+xml'});res.end(inviteSvg(origin,code));return;
  }
  let path;
  try{path=decodeURIComponent(url.pathname);}catch{return fail(400,'地址格式错误。');}
  const asset=assets.get(path==='/'||path==='/games/boai'||path==='/games/boai/'?'/index.html':path);
  if(!asset)return fail(404,'找不到该资源。');
  asset.body??=await readFile(asset.url);
  res.writeHead(200,{...headers,'Content-Type':asset.type,'Content-Length':asset.body.length,
   'Cache-Control':path.startsWith('/assets/')?'private,max-age=3600':'no-cache'});
  res.end(req.method==='HEAD'?undefined:asset.body);
}
const server=createServer((req,res)=>observer.http(req,res,()=>route(req,res).catch(error=>{
  if (res.destroyed || res.writableEnded) return;
  if (res.headersSent) return res.destroy();
  const status = [413,429].includes(error?.statusCode) ? error.statusCode : 500;
  json(res,status,{ok:false,message:'请求处理失败。'});
})));
server.on('error',e=>{console.error('启动失败。',e.code||'请检查网卡设置。');process.exitCode=1;});
server.listen(port,host,()=>{
  authority=host+':'+server.address().port;origin='http://'+authority;
  console.log(origin+'/games/boai');
  server.once('close',observer.startRuntime());
  console.log('请保留此窗口。关闭后本次房间和牌局会清除。');
  if(open&&process.platform==='win32'){
    const browser=spawn('rundll32.exe',['url.dll,FileProtocolHandler',origin+'/games/boai'],{detached:true,windowsHide:true,stdio:'ignore'});
    browser.on('error',()=>console.log('如未自动打开，请在浏览器输入上方地址。'));
    browser.unref();
  }
  if(argv.includes('--choose')||argv.includes('--interactive')){
    console.log('结束游戏后，在此输入 Q 并回车即可停止联机。');
    const reader=createInterface({input:process.stdin,output:process.stdout});
    reader.on('line',line=>{
      if(line.trim().toUpperCase()!=='Q')return;
      reader.close();process.stdin.pause();
      // A Windows console or parent process can keep stdin open after Q.
      server.close(()=>process.stdout.write('牌桌已关闭。\n',()=>process.exit(0)));
      server.closeAllConnections();
    });
  }
});
