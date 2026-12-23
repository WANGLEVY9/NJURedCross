// 本地试玩专用。默认只监听本机，不加载学校账户、线上数据库、外部 STUN 或平台中间件。
import { observer } from '../../lib/observability.js';
import { headers } from './lib/table-headers.js';
import { inviteSvg } from './lib/invitation.js';
import { createServer } from 'node:http';
import { createServer as createTLS } from 'node:https';
import { readFileSync, createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { networkInterfaces } from 'node:os';
import { extname } from 'node:path';

for (const k of Object.keys(process.env)) {
  if (/^(UNO_STATS_|SEATABLE_|UNO_RTC_|NJUBOX_)/.test(k)) delete process.env[k];
}
const {handleUnoRequest} = await import('./lib/games/uno-room.js');
const localIPs = Object.values(networkInterfaces()).flat().filter(en => !en.internal && en.family==='IPv4'
  && /^(?:10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.)/.test(en.address)).map(e=>e.address);
const args = process.argv.slice(2);
const param = k => args.find(a=>a.startsWith('--'+k+'='))?.slice(k.length+3);
const port = Number(param('port') || 17771);
const host = param('bind') || '127.0.0.1';
if (host!=='127.0.0.1' && !localIPs.includes(host)) {
  throw Error('请选择电脑当前的局域网 IPv4 地址。可选地址为 '+localIPs.join('、'));
}
if(!Number.isInteger(port)||port<1024||port>65535) throw Error('端口须在 1024 至 65535 之间');
const tls=args.some(a=>/^--(?:cert|key)(=|$)/.test(a));
if(tls&&(!param('cert')||!param('key')))throw Error('使用 HTTPS 时，请同时指定完整的证书路径和私钥路径。');
const scheme = tls ? 'https' : 'http';
const allowed = new Set([host+':'+port]);
if(host==='127.0.0.1')allowed.add('localhost:'+port);
const types = {'.html':'text/html; charset=utf-8','.js':'application/javascript; charset=utf-8',
  '.png':'image/png','.css':'text/css; charset=utf-8','.webp':'image/webp','.mp3':'audio/mpeg','.wav':'audio/wav',
  '.txt':'text/plain; charset=utf-8','.svg':'image/svg+xml','.woff2':'font/woff2'};
function fail(res,n,msg){if(res.headersSent){res.destroy();return;}
  res.writeHead(n,{...headers,'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify({ok:false,message:msg}));}
async function route(req,res){
  const authority=req.headers.host;
  if(!allowed.has(authority) || (req.headers.origin && req.headers.origin!==scheme+'://'+authority) ||
      req.headers['sec-fetch-site']==='cross-site' && req.headers['sec-fetch-mode']!=='navigate')return fail(res,403,'只允许从本地牌桌发起请求');
  const url=new URL(req.url,scheme+'://'+authority);
  if(url.host!==authority)return fail(res,403,'来源不符');
  if(url.pathname==='/local-info') {
    res.writeHead(200,{...headers,'Content-Type':'application/json'});
    res.end(JSON.stringify({app:'njurc-uno-local',loopback:host==='127.0.0.1',scheme}));return;
  }
  if(url.pathname==='/invite.svg'&&req.method==='GET'){
    const code=url.searchParams.get('room');
    if(!code||!/^[A-HJ-NP-Z2-9]{4}$/.test(code))return fail(res,400,'房间码格式不正确');
    const svg=inviteSvg(scheme+'://'+authority,code);
    res.writeHead(200,{...headers,'Content-Type':'image/svg+xml','Cache-Control':'private,no-store'});
    res.end(svg);return;
  }
  if(url.pathname.startsWith('/api/')){
    if(req.method==='POST' && req.headers['content-type']?.split(';')[0]!=='application/json') return fail(res,415,'需要 JSON');
    if(!await handleUnoRequest(req,res,url,null))fail(res,404,'房间不存在或已关闭');
    return;
  }
  if(!['HEAD','GET'].includes(req.method))return fail(res,405,'请求方式不支持');
  const path=url.pathname==='/'?'/index.html':url.pathname;
  if(!/^\/(?:[\w-]+\/)*[\w-]+\.[a-z0-9]+$/.test(path) || !types[extname(path)])return fail(res,404,'找不到文件');
  // Only the original card art and avatars are shared with the web portal.
  const shared=/^\/assets\/uno\/[\w-]+\.webp$/.test(path);
  const file=new URL((shared?'../../public':'./public')+path,import.meta.url);
  const meta=await stat(file).catch(()=>null);
  if(!meta?.isFile())return fail(res,404,'找不到文件');
  let start=0,end=meta.size-1,status=200;
  const h={...headers,'Content-Type':types[extname(path)],'Accept-Ranges':'bytes',
    ETag:'"'+meta.size+'-'+Math.trunc(meta.mtimeMs)+'"'};
  if(req.headers['if-none-match']===h.ETag && !req.headers.range){res.writeHead(304,h);res.end();return;}
  if(req.headers.range){
    const m=/^bytes=(\d*)-(\d*)$/.exec(req.headers.range);
    if(m && (m[1]||m[2])){
      start=m[1]?Number(m[1]):Math.max(0,meta.size-Number(m[2]));
      if(m[1]&&m[2])end=Math.min(end,Number(m[2]));
    }else start=meta.size;
    if(start>end){res.writeHead(416,{'Content-Range':'bytes */'+meta.size});res.end();return;}
    h['Content-Range']='bytes '+start+'-'+end+'/'+meta.size;status=206;
  }
  res.writeHead(status,{...h,'Content-Length':end-start+1});
  if(req.method==='HEAD'){res.end();return;}
  const stream=createReadStream(file,{start,end});
  res.on('close',()=>stream.destroy());
  stream.on('error',()=>res.destroy());stream.pipe(res);
}
function handler(req,res){
  return observer.http(req,res,()=>route(req,res).catch(()=>fail(res,500,'本机服务暂时不可用')));
}
export const service=tls?createTLS({key:readFileSync(param('key')),cert:readFileSync(param('cert'))},handler):createServer(handler);
service.on('error',e=>{console.error(e.code==='EADDRINUSE'?'该端口正被占用，请打开已运行的试玩或使用 --port=其他端口。':e.message);process.exitCode=1;});
service.listen(port,host,()=>console.log('南小红 UNO  '+scheme+'://'+host+':'+port+'/  按 Ctrl+C 结束本机服务。'));
