import { publicFrame } from '../session.js';

// Only this adapter sees the private game. Night-time changes are announced by the host at dawn.
export function tableFrame(game, reveal = false) {
  const board = publicFrame(game, reveal);
  if (board.identities) return board;
  const day = game.phase === 'day';
  const result = day ? game.dayState.result : null;
  const left = day ? game.players.filter(p => p.left).map(p => p.seat) : null;
  return {
    title:board.title, count:game.playerCount, weather:board.weather,
    resilience:game.resilience, night:!day, over:game.winner === 'community' || game.winner === 'evil',
    left, noVote:day && game.dayState.noNominate === true,
    ballot:result ? {
      round:result.round, top:result.top,
      out:game.players.find(p => p.id === result.executed)?.seat ?? null,
      tie:result.tied?.length > 1
    } : null
  };
}

// Fictional public examples. No game or seat assignments are created for the review controls.
export function sampleFrame(n, scene) {
  const base={count:n, weather:null, resilience:3, left:[], noVote:false, ballot:null, over:false, night:false};
  const need=Math.max(2,Math.ceil(n/2)-1);
  return {...base,...[
    {title:'首夜',left:null,night:true},
    {title:'第 1 天',weather:'rainstorm',ballot:{round:1,top:1,out:null,tie:true}},
    {title:'第 2 天',weather:'thunderstorm'},
    {title:'第 3 天',weather:'coldwave',resilience:4},
    {title:'第 4 天',weather:'shower',noVote:true},
    {title:'第 5 天',weather:'flood',left:[2],ballot:{round:2,top:need,out:2,tie:false}},
    {title:'社区阵营获胜',weather:'heatwave',left:[2,3],resilience:2,over:true,
      ballot:{round:1,top:Math.ceil((n-1)/2),out:3,tie:false}}
  ][scene]};
}
export const sceneCount=7;
