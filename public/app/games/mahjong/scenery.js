/* 只负责可见信息的呈现。牌面图、文字回退和辅助技术名称共用同一套牌码。 */
import { h } from '../../core/dom.js';
import { tileLabel, tileFaceCell, tileSuit } from './data.js';

const strokes = {
  hall: 'M3 11l9-8 9 8M6 10v10h12V10M10 20v-6h4v6',
  mahjong: 'M6 3h9q2 0 2 2v14q0 2-2 2H6q-2 0-2-2V5q0-2 2-2Zm12 2 2 1.5V18l-2 2M8 8h5v6H8zM10.5 6v11',
  mute: 'M11 4 6 9H3v6h3l5 5zM16 10l5 5m0-5-5 5',
  audio: 'M11 4 6 9H3v6h3l5 5zM15 8a6 6 0 0 1 0 8M18 5a10 10 0 0 1 0 14',
  book: 'M12 20C9 17 6 17 2 17V4q7 0 10 3 3-3 10-3v13c-4 0-7 0-10 3ZM12 7v13M5 8l4 1m-4 3 4 1m10-5-4 1m4 3-4 1',
  history: 'M3 10a9 9 0 1 1 1 7M3 5v5h5M12 7v5l4 3',
  close: 'M6 6l12 12M6 18 18 6',
  brush: 'M9 13 18 3q2-2 3 1L12 16M8 13c-5 0-2 5-6 7 8 1 11-2 9-5z',
  join: 'M11 4h8v16h-8M3 12h12m-4-4 4 4-4 4',
  link: 'M13 6l2-2a4.2 4.2 0 0 1 6 6l-4 4a4.2 4.2 0 0 1-6 0m0 4-2 2a4.2 4.2 0 0 1-6-6l4-4a4.2 4.2 0 0 1 6 0',
  check: 'M4 12l5 5L20 6',
};

export function icon(name) {
  return h('svg', {class:'mj-icon',attrs:{
    viewBox:'0 0 24 24', 'aria-hidden':'true', focusable:'false', fill:'none',
    stroke:'currentColor','stroke-width':'1.75','stroke-linecap':'round','stroke-linejoin':'round',
  }},h('path',{attrs:{d:strokes[name]}}));
}

export function tool(name,label,click,hotkey) {
  return h('button',{class:'mj-tool',type:'button',on:{click},
    attrs:{title:label+(hotkey?' ('+hotkey+')':''),'aria-label':label,'aria-keyshortcuts':hotkey}},
  icon(name),h('span',{text:label}));
}

export function portrait(seat) {
  return h('span',{class:'mj-portrait',attrs:{'aria-hidden':'true'},data:{seat:String(seat)}});
}

export function face(code, kind = 'table') {
  const back = kind === 'back';
  const button = kind === 'hand';
  const ornament = kind === 'decoration';
  const cell = tileFaceCell(code);
  const label = back ? '牌背' : tileLabel(code);
  const name = back ? 'back' : tileSuit(code);
  return h(button ? 'button' : 'span', {
    class:'mj-tile mj-tile--' + name + (cell ? ' has-face' : ' no-face'),
    type:button ? 'button' : null,
    vars:cell ? { '--mj-col':String(cell.col), '--mj-row':String(cell.row) } : null,
    attrs:ornament ? {'aria-hidden':'true'} : { 'aria-label':label },
    data:button ? { code } : !back && !ornament ? { tile:code } : null,
  }, h('span',{ class:'mj-piece', attrs:{ 'aria-hidden':'true' } },
    h('span',{ class:'mj-tile__face', text:back || ornament ? '' : label })));
}

export function deskLog(text) {
  // Only replace a public tile at the end of an engine line. A nickname may itself be a tile code.
  return text.replace(/(打出|碰|吃|杠) ([1-9][mps]|[ESWNZFB])。$/, (_,verb,tile) => verb+' '+tileLabel(tile)+'。');
}

export function recordSheet(log) {
  return h('section',{class:'mj-record'},
    h('h2',{text:'出牌记录'}),
    h('ol',null,...log.slice().reverse().map(row=>h('li',{text:deskLog(row.text)}))));
}

export function verdict(state, button) {
  const r=state.result;
  const won=r.type==='win';
  const main=won ? (r.selfDraw ? r.winner+'自摸和牌！' : r.winner+'和牌！') : r.text || '流局';
  const detail=won ? h('div',{class:'mj-summary'},
    r.winTile ? face(r.winTile,'decoration') : null,
    h('div',{class:'mj-summary__description'},
      h('strong',{text:(r.selfDraw?'自摸':r.from+' 点炮')+(r.winTile?' · '+tileLabel(r.winTile):'')}),
      h('p',{text:r.fans.map(f=>f.name).join(' · ') || '平胡'})),
    h('span',{class:'mj-fan-total'},h('b',{text:String(r.fan)}),' 番')) : null;
  return h('div',{class:'mj-modal mj-modal--result',data:{outcome:r.type}},
    h('span',{class:'mj-kicker',text:state.modeName+' · 本局结束'}),
    h('h2',{text:won ? r.selfDraw ? '自摸' : '和牌' : '流局'}),
    h('p',{class:'mj-result-main',text:main}),detail,
    h('ol',{class:'mj-result-seats',attrs:{'aria-label':'四家积分'}},
      ...state.players.map(p=>h('li',{class:p.won?'is-winner':''},
        portrait(p.seat),
        h('span',{text:p.name,attrs:{title:p.name}}),
        p.won ? h('small',{text:'已和'}) : null,
        h('b',{text:(p.score>0?'+':'')+p.score})))),
    button);
}
