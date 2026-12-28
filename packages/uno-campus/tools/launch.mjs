// Start only on the chosen interface. A second click reuses a matching
// local service instead of replacing it or redirecting to an unknown program.
import { spawn } from 'node:child_process';
import { networkInterfaces } from 'node:os';
import { createInterface } from 'node:readline/promises';
import process from 'node:process';

const lan=process.argv.includes('--lan');
const preview=process.argv.includes('--print-only');
const noOpen=process.argv.includes('--no-open');
const privateIP=/^(?:10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.)/;

function open(url){
 console.log('浏览器没有自动打开时，复制这个地址到浏览器即可。');
 console.log('\n    '+url+'\n');
 if(noOpen||process.platform!=='win32')return;
 const proc=spawn('rundll32.exe',['url.dll,FileProtocolHandler',url],{detached:true,windowsHide:true,stdio:'ignore'});
 proc.on('error',()=>console.log('请手动打开上面的本机地址。'));
 proc.unref();
}
async function address(){
 if(!lan)return '127.0.0.1';
 const list=Object.entries(networkInterfaces()).flatMap(([name,ips])=>ips.filter(i=>!i.internal&&
    i.family==='IPv4'&&privateIP.test(i.address)).map(i=>({name,ip:i.address})));
 list.sort((a,b)=>Number(/virtual|wsl|docker|vpn|vEthernet|VMware/i.test(a.name))-Number(/virtual|wsl|docker|vpn|vEthernet|VMware/i.test(b.name)));
 console.log('这次将在所选局域网开放临时牌桌。仅在可信的家庭或社团网络中使用。');
 console.log('手机和电脑连同一个网络，在好友房选择「扫码加入」。普通 HTTP 仅供打牌和文字聊天。');
 if(!list.length)throw Error('没有检测到可用的局域网 IPv4 地址。请连接可信网络后再启动，或用「启动好友房.cmd」。');
 if(list.length===1||preview)return list[0].ip;
 console.log('请选择与手机相连的网卡。');
 list.forEach(({name,ip},i)=>console.log('  '+(i+1)+'. '+name+'   '+ip));
 const read=createInterface({input:process.stdin,output:process.stdout});
 try{
   const answer=(await read.question('输入编号并回车，直接回车退出  ')).trim();
   if(!answer)return null;
   const i=Number(answer)-1;
   if(!Number.isInteger(i)||!list[i])throw Error('请选择列出的编号。');
   return list[i].ip;
 }finally{read.close();}
}
async function main(){
 if(Number(process.versions.node.split('.')[0])<22)throw Error('需要 Node.js 22 或更高版本。也可以直接打开单文件版。');
 console.log('\n南小红 UNO　'+(lan?'手机同网试玩':'本机好友房')+'\n');
 const ip=await address();
 if(!ip)return;
 const port=Number(process.argv.find(arg=>arg.startsWith('--port='))?.slice(7)||(lan?17772:17771));
 if(!Number.isInteger(port)||port<1024||port>65535)throw Error('端口须在 1024 至 65535 之间。');
 const url='http://'+ip+':'+port+'/';
 if(preview){console.log(url);return;}
 let r;
 try{r=await fetch(url+'local-info',{redirect:'error',signal:AbortSignal.timeout(1200)});}catch{/* No existing game service. */}
 if(r){
   const info=await r.json().catch(()=>null);
   if(!r.ok||info?.app!=='njurc-uno-local'||info.loopback!==!lan||info.scheme!=='http')throw Error('这个端口已被其他程序占用，请改用其他端口。');
   console.log('已找到正在运行的本地牌桌。');open(url);return;
 }
 process.argv.splice(2,Infinity,'--port='+port,'--bind='+ip);
 const {service}=await import('../server.mjs');
 const started=()=>{
   console.log('保留这个窗口即可继续游玩。关闭它会结束临时房间。');
   open(url);
 };
 if(service.listening)started();else service.once('listening',started);
}
main().catch(err=>{console.error(err.message);process.exitCode=1;});
