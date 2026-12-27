/* ==========================================================================
   南小红 UNO —— 联机语音连麦
   - 纯 WebRTC（getUserMedia + RTCPeerConnection 网状直连），不引第三方库、不加
     WebSocket/socket.io、不改平台 CSP；WebRTC 的 ICE/DTLS 走 UDP，不受 connect-src 管。
   - 信令复用 UNO 房间已有的「同源 SSE 推状态 + POST action」通道：新增 rtc 动作，
     只改 lib/games/uno-room.js（UNO 自己的模块），不碰 server.js / 平台页面。
   - 默认关闭、必须用户手势开启；只与同房间的在线真人席位建连。
   - ⚠️ 无 TURN 服务器时，跨运营商 / 对称 NAT 的公网用户可能连不上（host + srflx
     候选失败）。生产要稳定需自建 coturn 并通过 UNO_RTC_ICE_JSON 下发，见交付说明。
   ========================================================================== */

// 本地试玩不向外部 STUN 发起请求。可由私有测试服务显式配置。
const DEFAULT_ICE = [];

function requestMic() {
  const constraints = {
    audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    video: false,
  };
  if (navigator.mediaDevices?.getUserMedia) {
    return navigator.mediaDevices.getUserMedia(constraints);
  }
  // 旧版 Chromium / Safari：走带回调的 legacy 接口。
  const legacy = navigator.getUserMedia || navigator.webkitGetUserMedia || navigator.mozGetUserMedia;
  if (!legacy) return Promise.reject(new Error('unsupported'));
  return new Promise((resolve, reject) => legacy.call(navigator, constraints, resolve, reject));
}

export class UnoVoice {
  /**
   * @param {{sendSignal:(payload:object)=>void, onStatus?:(text:string)=>void,
   *          onPeers?:(count:number)=>void}} hooks
   */
  constructor({ sendSignal, onStatus = () => {}, onPeers = () => {} } = {}) {
    this.sendSignal = sendSignal;
    this.onStatus = onStatus;
    this.onPeers = onPeers;
    this.active = false;
    this.playbackBlocked = false;
    this.muted = false;
    this.push = false;
    this.starting = false;
    this.generation = 0;
    this.mix = new Map();
    this.retries = new Map();
    this.recoveringPeers = new Set();
    this.dialog = null;
    this.meter = null;
    this.status = '未开启';
    this.seat = null;
    this.roomKey = null;
    this.seats = [];
    this.stream = null;
    this.playbackBlocked = false;
    this.peers = new Map();       // peerSeat -> { pc, audio }
    this.seen = new Set();        // 已消费的信令 id（SSE 与轮询会重复推送）
    this.iceServers = DEFAULT_ICE.slice();
  }

  setIce(servers) {
    this.iceServers = Array.isArray(servers) ? servers : DEFAULT_ICE.slice();
  }

  get peerCount() {
    return [...this.peers.values()].filter(({ pc }) =>
      pc.connectionState === 'connected' || ['connected', 'completed'].includes(pc.iceConnectionState)).length;
  }

  setStatus(text) {
    this.status = text;
    this.onStatus(text);
  }

  send(payload) {
    if (this.sendSignal) this.sendSignal(payload);
  }

  /** 每次收到房间投影时调用：同步席位、清理离场连接、消费新信令。 */
  sync(view) {
    if (!view) return;
    const key = `${view.roomId || ''}:${view.seat}`;
    if (this.roomKey && this.roomKey !== key) {
      this.stop(false);
      this.seen.clear();
    }
    this.roomKey = key;
    this.seat = Number(view.seat);
    this.seats = (view.seats || []).map((entry, index) => ({ ...entry, index }));

    const live = new Set(this.seats
      .filter((entry) => entry.index !== this.seat && entry.kind === 'human' && entry.connected)
      .map((entry) => entry.index));
    for (const peer of this.retries.keys()) if (!live.has(peer)) this.retries.delete(peer);
    if (this.active) {
      for (const peer of [...this.peers.keys()]) if (!live.has(peer)) {
        this.closePeer(peer);
        if(this.seats[peer]?.kind==='human')this.recoveringPeers.add(peer);
      }
      // A restored stream may describe an already-live local microphone.
      // Re-negotiate that pair only. Never call getUserMedia on a reconnect.
      for (const peer of this.recoveringPeers){
        if (this.seats[peer]?.kind!=='human'){this.recoveringPeers.delete(peer);continue;}
        if (!live.has(peer))continue;
        this.recoveringPeers.delete(peer);
        this.send({to:peer,kind:'hello',data:{resume:true,retry:true}});
      }
    }

    for (const signal of (view.rtc || [])) {
      if (!signal || !signal.id || this.seen.has(signal.id) || Number(signal.from) === this.seat) continue;
      if (signal.to !== null && signal.to !== undefined && Number(signal.to) !== this.seat) continue;
      this.seen.add(signal.id);
      if (live.has(Number(signal.from)) || signal.kind === 'bye') void this.handleSignal(signal);
    }
    if (this.seen.size > 400) this.seen = new Set([...this.seen].slice(-200));
    this.onPeers(this.peerCount);
  }

  /** 开启麦克风并广播 hello；只有席位号更小的一方向对方发 offer，避免 offer 冲突。 */
  async start() {
    if (this.active) return true;
    if (this.starting) return false;
    if (!window.isSecureContext) { this.setStatus('请通过 HTTPS 打开语音'); return false; }
    if (document.featurePolicy?.allowsFeature('microphone') === false) {
      this.setStatus('当前页面禁用麦克风，请刷新后重试');
      return false;
    }
    const Ctor = window.RTCPeerConnection || window.webkitRTCPeerConnection;
    if (!Ctor) { this.setStatus('当前浏览器不支持语音连麦'); return false; }
    const generation = ++this.generation;
    this.starting = true;
    this.setStatus('等待授权');
    try {
      const stream = await requestMic();
      if (generation !== this.generation) {
        for (const track of stream.getTracks()) track.stop();
        return false;
      }
      this.stream = stream;
      for (const track of stream.getAudioTracks()) {
        track.enabled = !this.push;
        track.onended = () => {
          if (this.stream === stream){this.stop();this.setStatus('麦克风已断开，请重新加入连麦');}
        };
      }
    } catch (error) {
      if (generation !== this.generation) return false;
      this.starting = false;
      const denied = error && (error.name === 'NotAllowedError' || error.name === 'PermissionDeniedError');
      this.setStatus(denied ? '麦克风权限被拒绝' : error?.name==='NotFoundError'?'没有找到麦克风':
         error?.name==='NotReadableError'?'麦克风被占用或暂不可用':'无法打开麦克风');
      return false;
    }
    this.starting = false;
    this.active = true;
    this.muted = this.push;
    this.meter = setInterval(() => this.pollLevels(), 220);
    this.setStatus('语音已开启');
    this.send({ to: null, kind: 'hello', data: null });
    this.onPeers(this.peerCount);
    return true;
  }

  stop(notify = true) {
    this.generation++;
    clearInterval(this.meter);
    this.dialog?.close();
    this.dialog?.remove();
    this.dialog = null;
    this.mix.clear();
    this.onSpeaking?.(null,false);
    this.retries.clear();this.recoveringPeers.clear();
    this.markSpeaking(this.seat, false);
    this.starting = false;
    if (notify && this.active) this.send({ to: null, kind: 'bye', data: null });
    this.active = false;
    this.playbackBlocked = false;
    this.muted = false;
    if (this.stream) {
      for (const track of this.stream.getTracks()) track.stop();
      this.stream = null;
    }
    for (const peer of [...this.peers.keys()]) this.closePeer(peer);
    this.setStatus('未开启');
    this.onPeers(0);
  }

  dispose() {
    this.stop();
    this.seen.clear();
  }

  /** 切换静音，返回切换后是否静音。 */
  toggleMute() {
    if (!this.active || !this.stream) return this.muted;
    return this.setMuted(!this.muted);
  }

  setMuted(quiet) {
    if (!this.active || !this.stream) return this.muted;
    this.muted = Boolean(quiet);
    if (this.muted) this.markSpeaking(this.seat, false);
    for (const track of this.stream.getAudioTracks()) track.enabled = !this.muted;
    return this.muted;
  }

  async ensureOffer(peer) {
    if (!this.active || !Number.isInteger(this.seat) || this.seat >= peer) return;
    if (this.peers.has(peer)) return;
    let pc;
    try {
      pc = this.createPeer(peer);
      const offer = await pc.createOffer({ offerToReceiveAudio: true });
      await pc.setLocalDescription(offer);
      if (this.peers.get(peer)?.pc !== pc) return;
      this.send({ to: peer, kind: 'offer', data: pc.localDescription });
    } catch {
      if (this.peers.get(peer)?.pc === pc) this.closePeer(peer);
    }
  }

  async handleSignal(signal) {
    const peer = Number(signal.from);
    if (!Number.isInteger(peer) || peer === this.seat) return;
    if (signal.kind === 'bye') {
      this.recoveringPeers.delete(peer);
      this.retries.delete(peer);
      this.closePeer(peer);
      if (this.active && !this.retries.size) this.setStatus('语音已开启');
      return;
    }
    if (signal.kind === 'hello') {
      // 对方刚开麦：若我这席位更小，由我发起 offer，不必等对方重发。
      if (!this.active) return;
      if (this.seat < peer) {
        if (signal.to == null || signal.data?.retry) this.closePeer(peer);
        void this.ensureOffer(peer);
      } else if (signal.to == null || signal.data?.resume) {
        // 较大席位先开麦时，定向回应后来者，只有小席位发 offer。
        this.send({ to: peer, kind: 'hello', data: signal.data?.resume?{retry:true}:null });
      }
      return;
    }
    if (!this.active || !signal.data) return;
    let pc = this.peers.get(peer)?.pc;
    if (signal.kind === 'offer' && pc?.remoteDescription) {
      this.closePeer(peer);
      pc = null;
    }
    try {
      if (!pc) pc = this.createPeer(peer);
      const entry = this.peers.get(peer);
      if (signal.kind === 'offer') {
        await pc.setRemoteDescription(signal.data);
        // 旧浏览器可能没有 getSenders；有流且尚未加轨时补一次。
        const senders = typeof pc.getSenders === 'function' ? pc.getSenders() : [];
        if (this.stream && !senders.length) {
          for (const track of this.stream.getAudioTracks()) pc.addTrack(track, this.stream);
        }
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        if (this.peers.get(peer)?.pc !== pc) return;
        this.send({ to: peer, kind: 'answer', data: pc.localDescription });
      } else if (signal.kind === 'answer') {
        if (pc.signalingState === 'have-local-offer') await pc.setRemoteDescription(signal.data);
      } else if (signal.kind === 'candidate') {
        // The first candidate keeps the old shape so either client version can use it.
        const { more, ...first } = signal.data;
        const candidates = Array.isArray(more) ? [first, ...more.slice(0, 7)] : [first];
        for (const item of candidates) {
          if (!item || typeof item.candidate !== 'string') continue;
          if (pc.remoteDescription) {
            try { await pc.addIceCandidate(item); } catch { /* Try other network interfaces too. */ }
          } else if (entry.pending.length < 32) entry.pending.push(item);
        }
      }
      if (pc.remoteDescription) {
        for (const candidate of entry.pending.splice(0)) {
          try { await pc.addIceCandidate(candidate); } catch { /* A stale candidate must not lose the rest. */ }
        }
      }
    } catch { /* 单条信令失败不拆连接，等下一轮 hello/offer 重建 */ }
  }

  // Only sample WebRTC levels locally. No audio buffers or level events leave the page.
  markSpeaking(seat, speaking) {
    if (!Number.isInteger(seat) || typeof document === 'undefined') return;
    this.onSpeaking?.(seat,speaking);
    for (const el of document.querySelectorAll?.(`[data-uno-seat="${seat}"], [data-voice-seat="${seat}"]`) || []) {
      el.classList.toggle('uno-speaking', speaking);
    }
  }

  async pollLevels() {
    if (this.reading || !this.active || (typeof document !== 'undefined' && document.hidden)) return;
    this.reading = true;
    const generation = this.generation;
    let mine = false;
    try {
      await Promise.all([...this.peers].map(async ([peer, entry]) => {
        try {
          const stats = await entry.pc.getStats();
          if (this.peers.get(peer) !== entry) return;
          let speaking = false;
          stats.forEach(stat => {
            if (stat.kind !== 'audio') return;
            const prior = entry.levels.get(stat.id);
            entry.levels.set(stat.id, stat);
            const elapsed = prior ? stat.totalSamplesDuration - prior.totalSamplesDuration : 0;
            const power = elapsed > 0 ? (stat.totalAudioEnergy - prior.totalAudioEnergy) / elapsed : 0;
            if (!(stat.audioLevel > 0.025 || power > 0.025 ** 2)) return;
            if (stat.type === 'media-source') mine = true;
            if (stat.type === 'inbound-rtp') speaking = true;
          });
          this.markSpeaking(peer, speaking && !entry.audio?.muted);
        } catch { /* Levels are optional on older browsers. */ }
      }));
      if (generation === this.generation) this.markSpeaking(this.seat, mine && !this.muted);
    } finally { this.reading = false; }
  }

  applyMix(peer) {
    const audio = this.peers.get(peer)?.audio;
    const settings = this.mix.get(peer);
    if (!audio || !settings) return;
    audio.muted = settings.blocked || settings.volume === 0;
    try { audio.volume = settings.volume; } catch { /* Some mobile browsers control volume in hardware. */ }
  }

  openMixer() {
    if (!this.active || this.dialog?.open) return;
    const dialog = document.createElement('dialog');
    this.dialog = dialog;
    dialog.className = 'uno-mixer';
    dialog.setAttribute('aria-label', '房间调音');
    const add = (parent, tag, text) => {
      const el = document.createElement(tag);
      el.textContent = text;
      parent.append(el);
      return el;
    };
    add(dialog, 'h2', '房间调音');
    add(dialog, 'p', '仅影响你听到的声音，退出语音后重置。');
    this.seats.forEach(({ index, name, kind }) => {
      if (index === this.seat || kind !== 'human') return;
      const prefs = this.mix.get(index) || { volume: 1, blocked: false };
      this.mix.set(index, prefs);
      const row = add(dialog, 'div', '');
      const label = add(row, 'strong', name);
      label.dataset.voiceSeat = String(index);
      const slider = add(row, 'input', '');
      slider.type = 'range';
      slider.min = '0';
      slider.max = '100';
      slider.value = String(Math.round(prefs.volume * 100));
      slider.setAttribute('aria-label', name + '的音量');
      const level = add(row, 'output', slider.value + '%');
      const button = add(row, 'button', '');
      const update = () => {
        slider.disabled = prefs.blocked;
        slider.style.setProperty('--fill',slider.value+'%');
        button.textContent = prefs.blocked ? '恢复' : '屏蔽';
        button.setAttribute('aria-label', button.textContent + name);
        button.setAttribute('aria-pressed', String(prefs.blocked));
        level.textContent = prefs.blocked ? '静音' : slider.value + '%';
        this.applyMix(index);
      };
      slider.oninput = () => { prefs.volume = Number(slider.value) / 100; update(); };
      button.onclick = () => { prefs.blocked = !prefs.blocked; update(); };
      update();
    });
    if (!dialog.querySelector('input')) add(dialog, 'p', '等待其他玩家入座');
    add(dialog, 'button', '完成').onclick = () => dialog.close();
    dialog.onclose = () => {
      if (this.dialog === dialog) this.dialog = null;
      dialog.remove();
    };
    (document.fullscreenElement || document.body).append(dialog);
    dialog.showModal();
  }

  retryPeer(peer, entry) {
    if (!this.active || this.peers.get(peer) !== entry) return;
    this.closePeer(peer);
    const count = this.retries.get(peer) || 0;
    if (count >= 3) {
      this.setStatus('连接失败，请重新加入语音');
      return;
    }
    this.retries.set(peer, count + 1);
    this.setStatus('语音重连中');
    if (this.seat < peer) void this.ensureOffer(peer);
    else {
      // A lost directed hello also needs a bounded timeout while awaiting the offer.
      this.createPeer(peer);
      this.send({ to: peer, kind: 'hello', data: { retry: true } });
    }
  }

  createPeer(peer) {
    const Ctor = window.RTCPeerConnection || window.webkitRTCPeerConnection;
    let pc;
    try { pc = new Ctor({ iceServers: this.iceServers, iceCandidatePoolSize: 2 }); }
    catch {
      // A bad optional relay configuration must not disable local peers.
      this.iceServers = [];
      pc = new Ctor({ iceServers: [], iceCandidatePoolSize: 2 });
    }
    const entry = { pc, audio: null, pending: [], levels: new Map() };
    this.peers.set(peer, entry);
    if (this.stream) {
      for (const track of this.stream.getAudioTracks()) pc.addTrack(track, this.stream);
    }
    // Four seats can negotiate three peer connections each at once. Send nearby ICE
    // candidates together so that opening voice cannot consume the whole action burst.
    const gathered = [];
    const flush = () => {
      clearTimeout(entry.iceTimer);
      entry.iceTimer = null;
      if (!gathered.length || this.peers.get(peer) !== entry) return;
      const [first, ...more] = gathered.splice(0);
      this.send({ to: peer, kind: 'candidate', data: more.length ? { ...first, more } : first });
    };
    pc.onicecandidate = ({ candidate }) => {
      if (this.peers.get(peer) !== entry) return;
      if (!candidate) return flush();
      gathered.push(candidate.toJSON());
      if (gathered.length >= 8) flush();
      else if (!entry.iceTimer) entry.iceTimer = setTimeout(flush, 30);
    };
    pc.ontrack = (event) => {
      if (this.peers.get(peer) !== entry || entry.audio) return;
      const stream = event.streams[0];
      if (!stream) return;
      const audio = document.createElement('audio');
      audio.autoplay = true;
      audio.setAttribute('playsinline', '');
      audio.className = 'uno-voice-audio';
      audio.srcObject = stream;
      document.body.append(audio);
      entry.audio = audio;
      this.applyMix(peer);
      void audio.play().catch(() => { if (this.peers.get(peer) === entry) { this.playbackBlocked=true; this.onPeers(this.peerCount); } });
    };
    const check = () => {
      if (this.peers.get(peer) !== entry) return;
      this.onPeers(this.peerCount);
      const state = pc.connectionState || pc.iceConnectionState;
      if (state === 'connected' || state === 'completed') {
        clearTimeout(entry.timer);
        entry.timer = null;
        this.retries.delete(peer);
        if (!this.retries.size) this.setStatus('语音已开启');
      } else if (['failed', 'disconnected', 'closed'].includes(state) && !entry.recovering) {
        entry.recovering = true;
        clearTimeout(entry.timer);
        entry.timer = setTimeout(() => this.retryPeer(peer, entry), state === 'disconnected' ? 4500 : 900);
      }
      if (state === 'connected' || state === 'completed') entry.recovering = false;
    };
    entry.timer = setTimeout(() => this.retryPeer(peer, entry), 12000);
    pc.onconnectionstatechange = check;
    pc.oniceconnectionstatechange = check;
    this.onPeers(this.peerCount);
    return pc;
  }

  async resumeAudio() {
    const results = await Promise.allSettled([...this.peers.values()].filter(e=>e.audio).map(e=>e.audio.play()));
    this.playbackBlocked=results.some(r=>r.status==='rejected');
    this.onPeers(this.peerCount);
  }

  closePeer(peer) {
    const entry = this.peers.get(peer);
    if (!entry) return;
    clearTimeout(entry.timer);
    clearTimeout(entry.iceTimer);
    this.markSpeaking(peer, false);
    this.peers.delete(peer);
    try { entry.pc.close(); } catch { /* 忽略 */ }
    if (entry.audio) { entry.audio.srcObject = null; entry.audio.remove(); }
    this.onPeers(this.peerCount);
  }
}
