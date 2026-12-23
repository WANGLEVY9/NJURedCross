// 同源房间。只在本标签页保留凭证；房间码可分享，凭证不写入邀请链接。
import { request } from '../../../../../../public/app/core/api.js';
import { reportTiming } from '../../../../../../public/app/core/telemetry.js';

const base = '/api/games/uno/rooms';
async function api(path, body) {
  const controller = new AbortController();
  // This deadline covers headers, body and any retry of a read. Never retry a room action.
  const timer = setTimeout(() => {
    controller.abort(new DOMException('Room request timed out', 'TimeoutError'));
  }, 6600);
  try {
    const result = await request(path, {
      method: body === undefined ? 'GET' : 'POST',
      body, signal: controller.signal, retryCsrf: false,
    });
    if (!result?.ok) throw new Error('房间回复格式不正确');
    return result;
  } catch (error) {
    // ApiError.path can contain a seat credential. Keep the status for reconnect,
    // but never let the URL, response body or transport error leave this boundary.
    if (error.status) throw Object.assign(new Error(error.message), { status: error.status });
    throw new Error(controller.signal.aborted ? '连接房间超时，正在重连' : '暂时连不上房间，正在等待本机服务');
  } finally {
    clearTimeout(timer);
  }
}

export async function joinRoom(name,code='',portrait=0){
  if(code&&!/^[A-Z2-9]{4,8}$/.test(code))throw new Error('请检查房间码');
  const {roomId,seat,token}=await api(code?base+'/'+code+'/join':base,{name,portrait});
  return {roomId,seat,token};
}
export class Room {
  constructor(auth,update,link,expired){
    this.auth=auth;this.update=update;this.link=link;this.expired=expired;
    this.path=base+'/'+auth.roomId+'/';
    this.query='?'+new URLSearchParams({seat:String(auth.seat),token:auth.token});
    this.version=-1;this.stopped=false;this.checking=false;this.ready=false;
    this.offline=false;
    this.disconnect=()=>{
      this.offline=true;this.ready=false;this.stream?.close();this.stream=null;
      this.link('网络中断，等待重连');
    };
    this.recover=()=>{
      if(!document.hidden&&!this.stopped){
        this.offline=false;void this.poll();
        if(!this.stream||this.stream.readyState===2)this.listen();
      }
    };
  }
  accept(view){
    if(!this.stopped&&view?.roomId===this.auth.roomId && view.version>this.version){
      this.version=view.version;this.update(view);
    }
  }
  async connect(){
    const view=await api(this.path+'state'+this.query);
    if(this.stopped)return;
    this.accept(view);this.listen();
    this.timer=setInterval(()=>{if(!this.ready)void this.poll();},1550);
    this.heartbeat=setInterval(()=>{if(this.offline)return;void this.send('ping').catch(e=>this.issue(e));if(this.stream?.readyState===2)this.listen();},9000);
    window.addEventListener('online',this.recover);
    window.addEventListener('offline',this.disconnect);
    document.addEventListener('visibilitychange',this.recover);
  }
  issue(error){
    if(this.stopped)return;
    if([404,401].includes(error?.status)){this.close();this.expired(error.message);return;}
    this.ready=false;this.link('正在重连');
  }
  listen(){
    if(this.stopped||!window.EventSource)return;
    this.stream?.close();
    const s=this.stream=new EventSource(this.path+'events'+this.query);
    // EventSource cannot set a custom trace header. Report connection attempts,
    // never the event payload, credential query or the lifetime of an open stream.
    let began = performance.now();
    const connected = outcome => {
      const now = performance.now();
      if (began !== null) {
        reportTiming({ route: this.path + 'events', method: 'GET', phase: 'api', outcome, durationMs: now - began });
      }
      began = outcome === 'success' ? null : now;
    };
    s.onopen=()=>{if(this.stream===s){connected('success');this.ready=true;this.link('');}};
    s.addEventListener('state',ev=>{
      if(this.stream!==s)return;
      let view;try{view=JSON.parse(ev.data);}catch{return;}
      this.ready=true;this.link('');this.accept(view);
    });
    s.onerror=()=>{if(this.stream===s&&!this.stopped){connected('network');this.ready=false;this.link('正在重连');void this.poll();}};
  }
  async poll(){
    if(this.stopped||this.offline||this.checking)return;
    this.checking=true;
    try{
      const view=await api(this.path+'state'+this.query+'&version='+this.version);
      if(!this.stopped&&!this.offline){this.link(this.ready?'':'轮询同步');if(!view.unchanged)this.accept(view);}
    }catch(e){this.issue(e);}finally{this.checking=false;}
  }
  async send(type,extra={}){
    if(this.stopped)return;
    if(this.offline)throw new Error('尚未联网，重连后再试');
    try{
      const result=await api(this.path+'action',{...this.auth,...extra,type});
      this.accept(result.view);return result;
    }catch(e){
      if(type!=='leave'&&type!=='rtc'){
        if([404,401].includes(e.status))this.issue(e);else void this.poll();
      }
      throw e;
    }
  }
  close(){
    this.stopped=true;this.stream?.close();this.stream=null;
    clearInterval(this.timer);clearInterval(this.heartbeat);
    window.removeEventListener('online',this.recover);
    window.removeEventListener('offline',this.disconnect);
    document.removeEventListener('visibilitychange',this.recover);
  }
  async leave(){
    const request=this.send('leave');
    this.close();await request;
  }
}
