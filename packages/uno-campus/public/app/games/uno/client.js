// 同源房间。只在本标签页保留凭证；房间码可分享，凭证不写入邀请链接。
import { request } from '../../../../../../public/app/core/api.js';
import { reportTiming } from '../../../../../../public/app/core/telemetry.js';
import { roomRequest } from '../../../../../../public/app/games/room-request.js';
import { campusSite } from './common.js';

const base = campusSite ? '/api/games/uno-campus/rooms' : '/api/games/uno/rooms';
const ROOM_TIMEOUT_MS = 6600;
async function api(path, body) {
  const controller = new AbortController();
  // This deadline covers headers, body and any retry of a read. Never retry a room action.
  const timer = setTimeout(() => {
    controller.abort(new DOMException('Room request timed out', 'TimeoutError'));
  }, ROOM_TIMEOUT_MS);
  try {
    const result = await roomRequest(request, base, path, body, controller);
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
      this.offline=true;this.stopStream();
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
  async voiceServers(){
    // The site may provide its own TURN relay. A local table needs no external discovery.
    if (!campusSite || this.stopped) return [];
    try {
      const result = await api('/api/games/uno-campus/config');
      return !this.stopped && Array.isArray(result.iceServers) ? result.iceServers : [];
    } catch { return []; }
  }
  async connect(){
    const view=await api(this.path+'state'+this.query);
    if(this.stopped)return;
    this.accept(view);this.listen();
    this.timer=setInterval(()=>{if(!this.ready)void this.poll();},1550);
    this.heartbeat=setInterval(()=>{if(this.offline)return;void this.send('ping').catch(e=>this.issue(e));if(!this.stream||this.stream.readyState===2)this.listen();},9000);
    window.addEventListener('online',this.recover);
    window.addEventListener('offline',this.disconnect);
    document.addEventListener('visibilitychange',this.recover);
  }
  issue(error){
    if(this.stopped)return;
    if([404,401].includes(error?.status)){this.close();this.expired(error.message);return;}
    this.ready=false;this.link('正在重连');
  }
  stopStream(){
    this.cancelStream?.();
    this.cancelStream = null;
    const stream = this.stream;
    this.stream = null;
    this.ready = false;
    stream?.close();
  }
  listen(){
    if(this.stopped || this.offline || !window.EventSource)return;
    this.stopStream();
    // Opening an HTTP stream doesn't mean the first usable state arrived.
    // Keep polling until it does, even after the observation deadline.
    let began, deadline;
    const finish = (outcome, id) => {
      if (began == null) return;
      clearTimeout(deadline);
      const durationMs = performance.now() - began;
      began = null;
      // An SSE id is arbitrary server text. Only forward request UUIDs.
      const requestId = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id) ? id : undefined;
      reportTiming({
        route: base + '/:id/events', method: 'GET', phase: 'api', outcome, durationMs, requestId,
        status: outcome === 'success' || outcome === 'incomplete' ? 200 : 0,
      });
    };
    const begin = () => {
      began = performance.now();
      deadline = setTimeout(() => finish('timeout'), ROOM_TIMEOUT_MS);
    };
    begin();
    let source;
    try {
      source = new window.EventSource(this.path + 'events' + this.query);
    } catch {
      finish('network');
      return;
    }
    this.stream = source;
    this.cancelStream = () => finish('aborted');
    source.addEventListener('state', event => {
      if (this.stream !== source) return;
      let view;
      try { view = JSON.parse(event.data); } catch { /* fall back to polling */ }
      if (view?.roomId !== this.auth.roomId || view.seat !== this.auth.seat ||
          !Number.isSafeInteger(view.version) || view.version < 0 || !Array.isArray(view.seats)) {
        finish('incomplete', event.lastEventId);
        this.ready = false;
        return;
      }
      finish('success', event.lastEventId);
      this.ready = true;
      this.link('');
      this.accept(view);
    });
    source.onerror = () => {
      if (this.stream !== source) return;
      finish('network');
      if (source.readyState === window.EventSource.CONNECTING) begin();
      this.ready = false;
      this.link('正在重连');
      void this.poll();
    };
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
      this.accept(result.view);
      // A proxy can buffer an open stream after a valid first event. Compare
      // the existing heartbeat reply with the last view before requesting data.
      if (type==='ping' && result.version>this.version && !this.stopped) {
        this.ready=false;
        await this.poll();
      }
      return result;
    }catch(e){
      if(type!=='leave'&&type!=='rtc'){
        if([404,401].includes(e.status))this.issue(e);else void this.poll();
      }
      throw e;
    }
  }
  close(){
    this.stopped=true;this.stopStream();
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
