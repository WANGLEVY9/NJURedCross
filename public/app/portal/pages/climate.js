import { mountClimate } from '../../games/climate/studio.js';
import { h } from '../../core/dom.js';

export default function page(){
  if(!document.querySelector('[data-climate-style]')){
    const v=document.documentElement.dataset.assetVersion;
    document.head.append(h('link',{rel:'stylesheet',href:'/styles/climate.css'+(v?'?v='+v:''),data:{climateStyle:'1'}}));
  }
  const node=h('div',{class:'cs-slot'});
  return {title:'气候哨兵 · 韧性社区',node,dispose:mountClimate(node)};
}
