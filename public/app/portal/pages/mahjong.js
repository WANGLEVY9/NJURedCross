import { gameStyles } from '../game-styles.js';
/* ==========================================================================
   麻将 · 双模式 —— 内建广场游戏页
   手机优先：四方环形牌桌 + 13/14 张手牌横排 + 弹窗式响应与定缺。
   两模式（推倒胡 / 血战到底）在单人开局或建房时选择，共用引擎与牌桌。
   ========================================================================== */
import { h } from '../../core/dom.js';
import {
  createGame, applyAction, canSelfDraw, tingTiles, claimOptions, gangChoices, aiAction,
  MODES, FAN_TUODAO, FAN_XUECAN, PLAYER_COUNT,
} from '../../games/mahjong/engine.js';
import { tileLabel, tileSuit } from '../../games/mahjong/data.js';
import { MahjongClient } from '../../games/mahjong/online.js';

import { createAudio } from '../../games/mahjong/audio.js';
import { createMotion } from '../../games/mahjong/motion.js';
import { createTable, fitTableLayout, overlayHeight } from '../../games/mahjong/table.js';

import { face, tool, icon, portrait, deskLog, recordSheet, verdict } from '../../games/mahjong/scenery.js';
import { createRiver, recordRiver } from '../../games/mahjong/river.js';

function ensureStyles() {
  if (typeof document === 'undefined') return;
  if (document.querySelector('link[data-mj-style]')) return;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  const version = document.documentElement.dataset.assetVersion;
  link.href = '/styles/mahjong.css' + (version ? '?v=' + encodeURIComponent(version) : '');
  link.dataset.mjStyle = '1';
  document.head.append(link);
}

const SUIT_NAMES = { m: '万', p: '筒', s: '条' };
const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function loadMahjongPage() {
  ensureStyles();
  const root = h('div', { class: 'mj-page' });
  let mode = 'tuodao';
  let localState = null;
  let nickname = '';
  let roomInput = '';
  let chatText = '';
  let toastTimer = null, autoTimer = null;
  let online = null, disposed = false, waiting = false, sending = false;
  let game = null, previousPhase, roomNode, viewportFrame = 0;
  const sound = createAudio(root);
  let river = createRiver(), sheet = null;
  const ornament = h('div', { class:'mj-evening', attrs:{ 'aria-hidden':'true' } },
    ...Array.from({ length:6 }, () => h('i')));
  const volume = tool('audio','音效',sound.toggle,'M');
  const ruleButton = tool('book','玩法番种',()=>openSheet(rulesNode(),'玩法与该模式番种'));
  const journal = tool('history','出牌记录',openRecord);
  const home = tool('hall','回大厅',()=>{
    if (!localState || online) return;
    if (localState.phase==='over') return resetLocal();
    openSheet(h('section',{class:'mj-confirm'},
      h('h2',{text:'返回大厅'}),
      h('p',{text:'本局练习会结束，是否返回大厅？'}),
      h('div',{class:'mj-action-row'},
        h('button',{type:'button',class:'mj-btn',text:'继续对局',on:{click:closeSheet}}),
        h('button',{type:'button',class:'mj-btn mj-btn--primary',text:'结束练习',on:{click:resetLocal}}))),
    '结束单机练习');
  });
  const variant = h('span',{ class:'mj-top__mode' });
  const top = h('header',{class:'mj-top'},
    h('a', { class: 'mj-plaza-link', href: '/community#games', data: { native: 'true' },
      'aria-label': '返回内建广场', text: '‹ 返回内建广场' }),
    h('div',{class:'mj-brand'},icon('mahjong'),
      h('span',{class:'mj-top__title',text:'南大红会 · 胡言乱语'}),
      h('span',{class:'mj-brand__game',text:'南小红麻将'})),
    h('div',{class:'mj-tools'},home,journal,ruleButton,volume));
  root.append(ornament,top);
  function syncVolume() {
    volume.firstElementChild.replaceWith(icon(sound.muted?'mute':'audio'));
    volume.setAttribute('aria-pressed',String(!sound.muted));
    volume.title=(sound.muted?'打开音效':'关闭音效')+' (M)';
  }
  syncVolume();
  root.addEventListener('mj-audiochange',syncVolume);
  async function openRecord() {
    const state=stateNow();
    if (!state || sheet) return;
    const record=recordSheet(state.log);
    openSheet(record,'出牌记录');
    if (!online) return;
    // 联机在点开时取一次本局的完整公开记录，不把整本牌谱塞进每次同步。
    const current=sheet;
    const revision=online.revision;
    try {
      const data=await client.history();
      if (data?.revision===revision && current===sheet && !disposed) record.replaceWith(recordSheet(data.log));
    } catch {
      if (current===sheet && !disposed) record.append(h('p',{class:'mj-hint',text:'暂时只能查看最近几条记录。'}));
    }
  }
  function resetLocal() {
    localState=null;
    closeSheet();
    render();
    root.querySelector('.mj-btn--primary')?.focus({preventScroll:true});
  }
  function closeSheet() {
    if (!sheet) return;
    sheet.close();
    sheet.remove();
    sheet=null;
    if (!disposed) maybeAutoAdvance();
  }
  function openSheet(content,label) {
    if (sheet || disposed) return;
    if (!online && autoTimer) { clearTimeout(autoTimer); autoTimer=null; }
    sound.cue('switch');
    const dismiss=tool('close','关闭',closeSheet);
    sheet=h('dialog',{class:'mj-sheet',attrs:{'aria-label':label}},dismiss,content);
    sheet.addEventListener('cancel',e=>{e.preventDefault();closeSheet();});
    sheet.addEventListener('click',e=>{
      if (e.target!==sheet) return;
      const r=sheet.getBoundingClientRect();
      if (e.clientX<r.left || e.clientX>r.right || e.clientY<r.top || e.clientY>r.bottom) closeSheet();
    });
    root.append(sheet);
    sheet.showModal();
  }
  let body;
  function showBody(node) {
    if (body && body !== node) body.replaceWith(node);
    else if (!body) root.append(node);
    body = node;
  }
  // 保留牌面文字和无障碍名称。只有图集确实可解码时才显示图案。
  const probe = new Image();
  probe.onload = () => { if (!disposed) root.classList.add('mj-faces-ready'); };
  probe.src = '/assets/mahjong/faces.svg';
  const back = new Image();
  back.onload = () => { if (!disposed) root.classList.add('mj-backs-ready'); };
  back.src = '/assets/mahjong/jade-back.svg';
  // 一张三维烘焙图覆盖所有牌。未解码或尺寸不对时继续使用矢量牌面。
  const relief = new Image();
  relief.decoding = 'async';
  relief.src = '/assets/mahjong/relief.webp';
  const ready = () => {
    if (!disposed && relief.naturalWidth === 2880 && relief.naturalHeight === 1712) {
      root.classList.add('mj-relief-ready');
    }
  };
  if (relief.decode) relief.decode().then(ready, () => {});
  else if (relief.complete) ready();
  else relief.onload = ready;

  const client = new MahjongClient({
    onState: view => {
      if (disposed) return;
      const old = online;
      online = view;
      waiting = false;
      if (view?.mode) mode = view.mode;
      if (view?.state && old?.state && view.revision === old.revision && game) {
        refreshPresence();
      } else {
        if (sheet && (view?.state || old?.state || view?.mode!==old?.mode)) closeSheet();
        render();
      }
    },
    onError: message => { waiting = false; showToast(message,true); },
  });

  // 使用同一个焦点边界，避免定缺和吃碰弹窗的焦点跳回页面顶部。
  root.addEventListener('keydown', (event) => {
    if (event.key !== 'Tab' || sheet || disposed) return;
    const dialog = root.querySelector('.mj-modal-wrap[role="dialog"]');
    if (!dialog) return;
    const nodes = [...dialog.querySelectorAll(FOCUSABLE)].filter((n) => n.offsetParent !== null);
    // 等待其他玩家的弹窗无可操作项，不困住键盘焦点。
    if (!nodes.length) return;
    const first = nodes[0];
    const last = nodes[nodes.length - 1];
    const active = document.activeElement;
    if (!dialog.contains(active)) { event.preventDefault(); first.focus(); return; }
    if (event.shiftKey && active === first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && active === last) { event.preventDefault(); first.focus(); }
  });

  function fitToast() {
    if (disposed || !root.querySelector('.mj-toast')) return;
    // 平台入场动画的 transform 会把 fixed 锚点改成整页。直接相对游戏容器定位。
    const topEdge=document.querySelector('.phead')?.getBoundingClientRect().bottom || 0;
    const rect=root.getBoundingClientRect();
    const zoom=rect.width/(root.offsetWidth || 1) || 1;
    root.style.setProperty('--mj-toast-top',Math.max(9,(Math.max(12,topEdge+10)-rect.top)/zoom)+'px');
  }

  function showToast(message, warn = false) {
    if (disposed) return;
    if (toastTimer) window.clearTimeout(toastTimer);
    root.querySelector('.mj-toast')?.remove();
    if (!message) return;
    if (warn) sound.cue('warning');
    const toast = h('div',{
      class:'mj-toast' + (warn ? ' is-warn' : ''),
      attrs:{ role:'status', 'aria-live':'polite' }, text:message,
    });
    root.append(toast);
    fitToast();
    toastTimer = window.setTimeout(()=>toast.remove(),3200);
  }

  function stateNow() { return onlineMode() ? online?.state || null : localState; }
  function onlineMode() { return Boolean(online); }
  function mySeat() { return onlineMode() ? online.seat : 0; }
  function isOnline() { return onlineMode(); }
  function canAct() {
    if (isOnline()) return Boolean(online?.myTurn);
    return Boolean(localState) && localState.turn === 0;
  }
  function dispatch(action) {
    if (sendingMove()) return;
    if (action.type === 'missing') sound.cue('switch');
    if (action.type === 'claim' && action.choice === 'pass') sound.cue('pass');
    if (isOnline()) { void client.action(action.type, action); return; }
    if (!localState) return;
    const result = applyAction(localState, action);
    if (result.error) { showToast(result.error, true); return; }
    recordRiver(river,action,result.state);
    localState = result.state;
    render();
  }

  function startLocal() {
    if (waiting) return;
    client.disconnect();
    showToast('');
    if (autoTimer) { window.clearTimeout(autoTimer); autoTimer = null; }
    river=createRiver();
    localState = createGame({
      playerCount: PLAYER_COUNT, mode, seed: Date.now() % 2147483647,
      names: Array.from({ length: PLAYER_COUNT }, (_, i) => i === 0 && nickname ? nickname : `玩家${i + 1}`),
    });
    online = null;
    render();
  }

  function sendingMove() {
    return isOnline() && client.inFlight != null && client.inFlight === online.revision;
  }

  async function enterRoom(join) {
    if (waiting || disposed) return;
    if (join && !/^[A-HJ-NP-Z2-9]{4}$/.test(roomInput.trim())) { showToast('请填写四位房间码。', true); return; }
    if (join && client.holdsSeat(roomInput)) { waiting = true; client.connect(); return; }
    if (!client.confirmSwitch()) return;
    waiting = true;
    showToast('');
    try {
      if (join) await client.join(roomInput, nickname);
      else await client.create(nickname, mode);
      if (!disposed) client.connect();
    } catch (error) {
      waiting = false;
      const message = error.message || (join ? '加入房间失败' : '创建房间失败');
      showToast(message + (client.joined ? ' 原座位仍保留。' : ''), true);
    }
  }

  async function leaveRoom() {
    if (waiting) return;
    waiting = true;
    const keepSeat = await client.leave();
    if (disposed) return;
    waiting = false;
    online = null;
    localState = null;
    chatText = '';
    render();
    showToast(keepSeat ? '已离席，点击「返回牌局」可回到原座位。' : '已离开房间。');
  }

  async function sendChat() {
    const text = chatText;
    if (sending || !text.trim() || !online) return;
    sending = true;
    try {
      if (await client.sendChat(text.trim()) && chatText === text && roomNode) {
        chatText = '';
        roomNode.querySelector('.mj-chat .mj-input').value = '';
      }
    } finally { sending = false; }
  }

  function modePicker() {
    const options = Object.values(MODES).map(m => {
      const button = h('button', {
        class:'mj-mode', type:'button', data:{ mode:m.id },
        on:{ click:() => {
          if (waiting || mode === m.id) return;
          sound.cue('switch',m.id==='tuodao'?-.23:.23);
          mode = m.id;
          root.dataset.mode = mode;
          syncSelection();
          button.focus({preventScroll:true});
        } },
      },
        h('span',{class:'mj-mode__art',attrs:{'aria-hidden':'true'}}),
        h('span',{class:'mj-mode__tick',attrs:{'aria-hidden':'true'}},icon('check')),
        h('span', { class: 'mj-mode__name', text: m.name }),
        h('span', { class: 'mj-mode__sub', text: m.tileCount + ' 张 · ' + (m.canChi ? '可吃' : '定缺不可吃') }));
      const description = h('div', null,
        h('p',{class:'mj-hint',text:m.desc}),
        h('p',{class:'mj-hint mj-hint--muted',text:m.note}));
      return { id:m.id, button, description };
    });

    // 保留大厅和摆件节点，避免每次切换都重新播放入场动画。
    function syncSelection() {
      for (const { id, button, description } of options) {
        const selected = id === mode;
        button.classList.toggle('is-active', selected);
        button.setAttribute('aria-pressed', String(selected));
        description.setAttribute('aria-hidden', String(!selected));
      }
    }
    syncSelection();
    return [
      h('div',{class:'mj-modes'}, options.map(item => item.button)),
      h('div',{class:'mj-intro',attrs:{'aria-live':'polite','aria-atomic':'true'}}, options.map(item => item.description)),
    ];
  }

  function lobbyNode() {
    const name = h('input',{
      class:'mj-input',attrs:{type:'text',maxlength:'16','aria-label':'你的昵称',placeholder:'如：南小红'},
      value:nickname,on:{input:e=>{ nickname=e.target.value; }},
    });
    const code = h('input',{
      class:'mj-input',attrs:{type:'text',maxlength:'4','aria-label':'房间码',autocapitalize:'characters',
        autocomplete:'off',spellcheck:'false',placeholder:'4 位房间码'},
      value:roomInput,on:{input:e=>{roomInput=e.target.value.toUpperCase();}},
    });
    return h('div',{class:'mj-lobby'},
      h('div',{class:'mj-lobby__hero'},
        h('h1',{attrs:{'aria-label':'南小红麻将 · 双模式'}},
          h('span',{class:'mj-inscription'},h('span',{text:'南小红'}),h('span',{text:'麻将'})),
          h('span',{class:'mj-seal',text:'双模式'})),
        h('p',{text:'推倒胡与血战到底，一桌两玩，开局前自由选择。'})),
      h('div',{class:'mj-still-life',attrs:{'aria-hidden':'true'}}),
      h('section',{class:'mj-card mj-entry'},
        h('h2',{class:'mj-legend',text:'选择玩法'}),
        modePicker(),
        h('label',{class:'mj-nick'},icon('brush'),h('span',{text:'你的昵称'}),name),
        h('div',{class:'mj-action-row mj-play'},
          h('button',{class:'mj-btn mj-btn--primary',type:'button',on:{click:startLocal}},'单机练习'),
          h('button',{class:'mj-btn',type:'button',on:{click:()=>void enterRoom(false)}},'创建联机房间')),
        h('div',{class:'mj-action-row mj-code'},
          h('label',null,icon('link'),code),
          h('button',{class:'mj-btn',type:'button',on:{click:()=>void enterRoom(true)}},icon('join'),'加入房间')),
        client.joined ? h('button',{
          class:'mj-btn mj-return',type:'button',
          on:{click:()=>{ if (!waiting) { waiting=true;client.connect();showToast('正在返回牌局…'); } }},
        },'返回牌局') : null));
  }

  function rulesNode() {
    const table = mode === 'xuecan' ? FAN_XUECAN : FAN_TUODAO;
    return h('section',{class:'mj-rules'},
      h('h2',null,h('i',{class:'mj-club',attrs:{'aria-hidden':'true'}}),MODES[mode].name+' · 玩法与番种'),
      h('p',{class:'mj-hint',text:MODES[mode].desc}),
      h('p',{class:'mj-hint',text:MODES[mode].note}),
      h('ul', { class: 'mj-rule-list' },
        ...table.map((f) => h('li', null,
          h('span', { class: 'mj-fan', text: `${f.fan} 番` }),
          h('strong', { text: f.name }), h('span', { text: ` — ${f.desc}` })))),
      h('p', { class: 'mj-hint mj-hint--muted', text: '本版为活动友好简化口径，非国标 81 番完整竞技规则；题目与科普内容以红会审核为准。' }));
  }

  function actionNode(state) {
    const pending = state.pending;
    if (!pending) {
      const canDraw = canAct() && !state.drew && state.phase === 'playing';
      const canSelfHu = canAct() && canSelfDraw(state, mySeat());
      const kongs = canAct() ? gangChoices(state, mySeat()) : [];
      const declareKong = tile => dispatch({ type:'gang', seat:mySeat(), tile });
      const ting = canAct() && state.drew && !canSelfHu ? tingTiles(state, mySeat()) : [];
      game.ting=ting;
      const own=state.players[mySeat()];
      const must=own.missing && own.hand.some(code=>tileSuit(code)===own.missing);
      const tip=canAct() ? canSelfHu ? '已成和牌' : canDraw ? '请摸牌'
        : must ? '先打完缺门牌' : '轮到你出牌'
        : (own.won ? '已和牌' : state.players[state.turn]?.name+' 正在出牌');
      return h('div', { class: 'mj-actions'+(canAct()?' is-active':'') },
        h('span',{class:'mj-turn-tip',text:tip}),
        h('button', { class: 'mj-btn mj-btn--primary', type: 'button', disabled: !canDraw, on: canDraw ? { click: () => dispatch({ type: 'draw', seat: mySeat() }) } : {} }, '摸牌'),
        h('button', { class: 'mj-btn mj-btn--primary', type: 'button', disabled: !canSelfHu, on: canSelfHu ? { click: () => dispatch({ type: 'hu', seat: mySeat() }) } : {} }, '自摸和牌'),
        kongs.length > 1 ? h('select', { class:'mj-btn', aria:{label:'选择开杠的牌'},
          on:{change:e=>{ const tile=e.target.value; e.target.value=''; if(tile)declareKong(tile); }} },
          h('option',{value:'',disabled:true,selected:true},'选择开杠'),...kongs.map(tile=>h('option',{value:tile},tileLabel(tile))))
          : h('button',{class:'mj-btn',type:'button',disabled:!kongs.length,on:kongs.length?{click:()=>declareKong(kongs[0])}:{}},'开杠'),
        h('span', { class: 'mj-ting', text: ting.length ? `打出可听\u3000${ting.map(tileLabel).join(' ')}` : '' }));
    }

    if (pending.kind === 'missing') {
      const isMe = pending.actor === mySeat();
      return modal(h('div', { class: 'mj-modal mj-choices' },
        h('span', { class: 'mj-kicker', text: '血战到底 · 开局' }),
        h('h2', { text: '请定缺' }),
        h('p', { class: 'mj-hint', text: isMe ? '缺门牌须先打完，不能碰杠。缺门未清不能和牌。' : `${state.players[pending.actor].name} 正在定缺…` }),
        h('div', { class: 'mj-options' },
          ...['m', 's', 'p'].map((suit) => h('button', {
            class: 'mj-option', type: 'button', disabled: !isMe, data:{ suit },
            on: isMe ? { click: () => dispatch({ type: 'missing', suit }) } : {},
          }, face(({m:"5m",p:"5p",s:"5s"})[suit],"decoration"),`缺${SUIT_NAMES[suit]}`)))), '定缺');
    }

    if (pending.kind === 'claim') {
      const isMe = pending.actor === mySeat();
      const seat = mySeat();
      const names = { hu:'和牌', gang:'杠', peng:'碰', chi:'吃' };
      const tile = pending.tile;
      const opts = claimOptions(state, seat).map(({choice,combo,sequence}) => h('button',{
        class:'mj-option' + (choice === 'hu' ? ' mj-option--hu' : ''), type:'button', data:{choice,combo},
        on:{click:()=>dispatch({type:'claim',choice,combo})},
      },sequence ? names[choice]+' '+sequence : names[choice]));
      return modal(h('div', { class: 'mj-modal mj-claim' },
        h('span', { class: 'mj-kicker', text: '响应出牌' }),
        face(tile,'decoration'),
        h('h2', { text: `${state.players[pending.by].name} 打出 ${tileLabel(tile)}` }),
        h('p', { class: 'mj-hint', text: isMe ? '你可以选择响应，或点「过」继续。' : `${state.players[pending.actor].name} 正在考虑…` }),
        h('div', { class: 'mj-options' },
          ...opts,
          h('button', { class: 'mj-option mj-option--pass', type: 'button', disabled: !isMe, on: isMe ? { click: () => dispatch({ type: 'claim', choice: 'pass' }) } : {} }, '过'))), '响应出牌');
    }
    return null;
  }

  /** MJ10：所有必须处理的弹窗都带对话框语义，焦点由 root 上的 keydown 陷阱约束。 */
  function modal(content, label = '对局提示') {
    return h('div', {
      class: 'mj-modal-wrap',
      attrs: { role: 'dialog', 'aria-modal': 'true', 'aria-label': label, tabindex:'-1' },
    }, content);
  }

  function resultNode(state) {
    if (state.phase !== 'over' || !state.result) return null;
    return modal(verdict(state,h('button',{
      class:'mj-btn mj-btn--primary',type:'button',disabled:isOnline() && !online.canRematch,
      on:{click:()=>isOnline() ? void client.rematch() : startLocal()},
    }, isOnline() ? '再来一局（房主）' : '再来一局')), isOnline() ? '联机对局结算' : '本局结算');
  }

  function roomBar() {
    if (!isOnline()) return null;
    const v = online;
    return h('div', { class: 'mj-roombar' },
      h('span', { class: 'mj-roombar__code', text: `房间 ${v.roomId}` }),
      h('span', { text: `${v.seats.filter((s) => s.connected).length}/${PLAYER_COUNT} 人 · ${v.modeName}` }),
      h('button', { class: 'mj-btn mj-btn--tiny', type: 'button', on: { click: () => void leaveRoom() } }, '离开'));
  }

  function lobbyOrRoom() {
    if (!isOnline() || online.state) return lobbyNode();
    const v=online;
    return h('div',{class:'mj-lobby mj-room'},
      h('section',{class:'mj-card mj-room__hall'},roomBar(),
        h('h1',{class:'mj-legend',text:'房间码 '+v.roomId}),
        h('p',{class:'mj-hint',text:v.modeName+' · 把房间码发给同学，凑齐 '+PLAYER_COUNT+' 人后由房主开局。'}),
        h('div',{class:'mj-seatlist',attrs:{'aria-label':'座位'}}, ...Array.from({length:PLAYER_COUNT},(_,i)=>{
          const s=v.seats[i];
          return h('div',{class:'mj-seatlist__row'+(!s?' is-empty':!s.connected?' is-offline':'')},
            portrait(i),
            h('span',{text:s ? s.name : (i+1)+'. 空位',attrs:{title:s?.name}}),
            s && (i===v.hostSeat || !s.connected) ?
              h('small',{text:(i===v.hostSeat?'房主':'')+(!s.connected?' 离线':'')}) : null);
        })),
        h('button',{class:'mj-btn mj-btn--primary',type:'button',disabled:!v.canStart,
          on:{click:()=>void client.start()}},'开始牌局'),
        h('div',{class:'mj-chatlog'},...(v.messages || []).map(m=>h('p',{text:m.name+': '+m.text}))),
        h('div',{class:'mj-chat'},
          h('input',{class:'mj-input',attrs:{type:'text',maxlength:'120','aria-label':'说点什么…',placeholder:'说点什么…'},
            value:chatText,on:{input:e=>{chatText=e.target.value;}}}),
          h('button',{class:'mj-btn',type:'button',on:{click:()=>void sendChat()}},'发送'))));
  }

  function maybeAutoAdvance() {
    if (autoTimer || sheet || isOnline() || !localState || localState.phase !== 'playing') return;
    const action = aiAction(localState);
    if (!action) return;
    autoTimer = window.setTimeout(() => {
      autoTimer = null;
      if (disposed || !localState) return;
      let result = applyAction(localState, action);
      // 兜底：出牌被拒（如血战缺门守卫）时换一张牌再试，避免 AI 卡死整局。
      if (result.error && action.type === 'discard') {
        for (const tile of localState.players[action.seat]?.hand || []) {
          result = applyAction(localState, { ...action, tile });
          if (!result.error) break;
        }
      }
      if (!result.error) { recordRiver(river,action,result.state);localState=result.state;render(); }
    }, action.type === 'discard' ? 515 + [0,15,82,35][action.seat] : action.type==='claim' ? 518 : 320);
  }

  function refreshRoom() {
    if (!roomNode) {
      roomNode = lobbyOrRoom();
      showBody(roomNode);
    } else {
      // 不替换正在输入的聊天框。让浏览器保留选区、输入法候选和软键盘。
      const snapshot = lobbyOrRoom();
      for (const selector of ['.mj-roombar', '.mj-seatlist', '.mj-chatlog']) {
        const a = roomNode.querySelector(selector);
        const b = snapshot.querySelector(selector);
        if (selector === '.mj-roombar') a.children[1].textContent=b.children[1].textContent;
        else a.replaceChildren(...b.childNodes);
      }
      roomNode.querySelector('.mj-btn--primary').disabled=!online.canStart;
    }
    const log=roomNode.querySelector('.mj-chatlog');
    log.setAttribute('aria-live','polite');
    log.scrollTop=log.scrollHeight;
  }

  function refreshPresence() {
    if (!game || !online) return;
    const bar=game.node.querySelector('.mj-roombar');
    if (bar) bar.children[1].textContent=roomBar().children[1].textContent;
    const rematch=game.node.querySelector('.mj-modal--result button');
    if (rematch) rematch.disabled=!online.canRematch;
    if (game.node.querySelector('.mj-modal-wrap') && rematch?.disabled) {
      game.node.querySelector('.mj-modal-wrap').focus({preventScroll:true});
    }
  }

  function clearTable() {
    if (!game) return;
    game.motion.dispose();
    game.table.dispose();
    game = null;
  }

  function fitTable() {
    if (!disposed) fitTableLayout(root, top, game);
  }

  function requestFit() {
    if (viewportFrame || disposed) return;
    viewportFrame = window.requestAnimationFrame(()=>{viewportFrame=0;fitTable();});
  }

  function renderTable(state) {
    const fresh = !game || (previousPhase === 'over' && state.phase !== 'over');
    if (fresh) {
      clearTable();
      const log=h('div',{class:'mj-log',attrs:{role:'log','aria-live':'polite'}});
      const node=h('div',{class:'mj-game'},roomBar(),log);
      const motion=createMotion(node,sound);
      const table=createTable({me:mySeat(),modeName:state.modeName,audio:sound,motion,busy:sendingMove,
        discard:tile=>dispatch({ type:'discard', tile, seat:mySeat() }),warn:showToast});
      game={node,log,motion,table,controls:null,forceAlign:true};
      variant.textContent=state.modeName;
      top.firstElementChild.append(variant);
      node.append(table.node);
      showBody(node);
    }
    const {node,table,log,motion}=game;
    const rows=state.log.slice(-4);
    if (log.lastElementChild?.textContent!==deskLog(rows.at(-1)?.text || '') || log.children.length!==rows.length) {
      log.replaceChildren(...rows.map(line=>h('p',{text:deskLog(line.text)})));
      log.scrollTop=log.scrollHeight;
    }
    const focusBefore=document.activeElement;
    const oldDialog=Boolean(game.controls?.classList.contains('mj-modal-wrap'));
    if (game.controls) game.controls.remove();
    const result = state.phase==='over';
    game.ting=[];
    const controls=result ? resultNode(state) : actionNode(state);
    game.controls=controls;
    if (controls) node.append(controls);
    const dialog=controls?.classList.contains('mj-modal-wrap');
    node.classList.toggle('has-modal',dialog);
    node.classList.toggle('is-finale',result);
    if (dialog && state.pending?.actor!==mySeat() && !result) controls.classList.add('is-waiting');
    if (dialog && state.pending?.kind==='missing') controls.classList.add('is-missing');
    // 先就位再测量，手牌动画不会因为日志增高或其它控件重排而漂移。
    table.update(state,online ? online.river : river.rows,game.ting);
    if (fresh) fitTable();
    requestFit();
    refreshPresence();
    if (dialog) {
      const first = controls.querySelector(FOCUSABLE);
      (first || controls).focus({preventScroll:true});
      if (!oldDialog || result) motion.play(controls.firstElementChild,[
        { opacity:0,transform:'translateY(8px) scale(.974)' },
        { opacity:1,transform:'none' },
      ],{duration:result ? 294 : 151,delay:state.pending?.kind==='claim' ? 188 : 0,
        fill:'backwards',easing:'cubic-bezier(.18,.72,.13,1)'});
      if (result && previousPhase!=='over') {
        motion.salute(controls.querySelector('h2'),state.result.type==='win' ? 'win' : 'drawGame');
      }
    } else if ((oldDialog || game.restoreFocus) && !game.mouse && !state.pending) {
      const first = table.hand.querySelector('.is-pickable');
      if (first) { first.focus({preventScroll:true}); game.restoreFocus=false; }
    }
    if (focusBefore && table.hand.contains(focusBefore) && focusBefore.disabled) focusBefore.blur();
    previousPhase=state.phase;
  }

  function render() {
    if (disposed) return;
    const state=stateNow();
    root.classList.toggle('is-playing',Boolean(state));
    root.classList.toggle('is-room',Boolean(online));
    root.dataset.mode=mode;
    home.hidden=!state || Boolean(online);
    journal.hidden=!state;
    if (state) {
      roomNode=null;
      renderTable(state);
    } else {
      const wasPlaying=Boolean(game);
      clearTable();
      previousPhase=null;
      variant.remove();
      if (isOnline()) refreshRoom();
      else { roomNode=null; showBody(lobbyNode()); }
      if (wasPlaying && window.scrollY>0) {
        const offset=root.getBoundingClientRect().top-overlayHeight(document.querySelector('.phead'));
        if (offset < -1) window.scrollTo({top:Math.max(0,window.scrollY+offset),behavior:'instant'});
      }
    }
    maybeAutoAdvance();
  }

  root.addEventListener('pointerdown',()=>{ if (game) game.mouse=true; },true);
  root.addEventListener('keydown',e=>{
    if (game) {
      game.mouse=false;
      if (e.repeat && ['Enter',' '].includes(e.key)) { e.preventDefault(); return; }
      if (['Enter',' '].includes(e.key)) game.restoreFocus=true;
    }
    if (e.key==='Enter' && !e.isComposing && e.target.matches('input') && !e.repeat) {
      if (e.target.closest('.mj-chat')) void sendChat();
      else if (e.target.maxLength===4) void enterRoom(true);
    }
  },true);
  root.addEventListener('click',e=>{
    if (e.target.closest('.mj-btn:enabled')) sound.cue('press');
  },true);
  function resizeView() {
    if (game) game.forceAlign=true;
    fitToast();
    requestFit();
  }
  window.addEventListener('scroll',fitToast,{passive:true});
  window.addEventListener('resize',resizeView);
  const resize=typeof ResizeObserver==='function' ? new ResizeObserver(requestFit) : null;
  resize?.observe(top);
  for (const el of document.querySelectorAll('.phead,.mobile-dock')) resize?.observe(el);
  document.fonts?.ready.then(requestFit);
  render();
  if (client.joined) client.connect();
  return {
    title:'南小红麻将 · 双模式',
    node:root,
    dispose() {
      disposed = true;
      closeSheet();
      clearTable();
      client.close();
      sound.dispose();
      resize?.disconnect();
      window.removeEventListener('resize',resizeView);
      window.removeEventListener('scroll',fitToast);
      window.cancelAnimationFrame(viewportFrame);
      if (toastTimer) window.clearTimeout(toastTimer);
      if (autoTimer) window.clearTimeout(autoTimer);
    },
  };
}

export default async function page(context) {
  if (!await gameStyles(context, 'mahjong')) return;
  return loadMahjongPage();
}
