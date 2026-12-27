import { gameStyles } from '../game-styles.js';
import { mountClimate } from '../../games/climate/site.js';
import { h } from '../../core/dom.js';

export default async function page(context){
  if(!await gameStyles(context,'climate','remote-table','climate-rooms'))return;
  const node=h('div',{class:'cs-slot'});
  return {title:'气候哨兵 · 韧性社区',node,dispose:mountClimate(node)};
}
