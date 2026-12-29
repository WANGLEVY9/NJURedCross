'use client';

import { useState } from 'react';
import { ArrowUpRight, Camera, Heart, PenLine } from 'lucide-react';
import { CampusGuide, type GuideTopic } from '@/components/portal/campus-guide';
import { SignArt } from '@/components/portal/campus-symbol';
import { ShellLink } from '@/components/shell/shell-link';
import { GulouGate, NorthBuilding } from './campus-landmarks';

const places = [
  { key: 'events', title: '参与活动', note: '找一场志愿服务', href: '/events' },
  { key: 'borrow', title: '借用物资', note: '查库存，去申请', href: '/materials/borrow' },
  { key: 'status', title: '查询报名', note: '查进度和签到', href: '/status' },
  { key: 'games', title: '校园桌游', note: '和同学开一局', href: '/community#games' },
] as const;

function Campus() {
  return (
    <>
      <svg className="park-distance" viewBox="0 0 1600 678" preserveAspectRatio="xMidYMax slice"
        aria-hidden="true" xmlns="http://www.w3.org/2000/svg">
        <g fill="#fffaf0">
          <path d="M-42 123Q1 65 48 93C78 4 210 27 215 108Q290 97 296 158H-42Z"/>
          <path d="M1291 210q18-42 72-26c-4-66 74-98 113-40 35-137 183-81 187 66Z"/>
          <path d="M208 275q10-32 59-31 28-92 100-15 64-8 82 46Z" opacity=".8"/>
          <path d="M1003 320q6-25 53-28c-4-47 61-53 80-17 61-21 85-1 93 45Z" opacity=".72"/>
        </g>
        <g className="park-birds" fill="none" stroke="#387493" strokeWidth="3.5" opacity=".72" strokeLinecap="round">
          <path d="M409 203q12 0 18 9 6-11 18-14M452 182q8 0 12 6 3-7 10-9"/>
          <path d="M1118 218q12-2 19 7 4-11 16-14M1161 236q8-2 12 3 4-8 11-10"/>
        </g>
        <path d="M-2400 290Q-800 410-50 280Q360 405 555 445q161-48 326 23Q1240 356 1610 307Q1960 380 4000 265V680H-2400Z" fill="#98d8d1"/>
      </svg>
      <svg className="park-landmark park-west" viewBox="-370 -4 740 344" aria-hidden="true">
        <NorthBuilding />
        <g className="park-campus-trees">
          <use href="#park-tree" transform="translate(-142 326) scale(1.19 1.31)" color="#84c879" />
          <use href="#park-tree" transform="translate(-90 333) scale(.64 .78)" color="#35a37d" />
          <use href="#park-tree" transform="translate(110 324) scale(.95 1.11)" color="#53b776" />
          <use href="#park-tree" transform="translate(166 332) scale(1.13 .77)" color="#328f73" />
        </g>
      </svg>
      <svg className="park-landmark park-east" viewBox="-210 -112 420 252" aria-hidden="true">
        <g className="park-gate-trees">
          <path fill="#7bc278" d="M-217 124Q-225 21-164-51Q-134-92-110-66Q-69-26-61 89Z" />
          <path fill="#52b677" d="M-138 23Q-113-39-87-54Q-48-81-9 24Z" />
          <path fill="#87cb7b" d="M-56 24Q-25-62 40-24L92 22Z" />
          <path fill="#46af76" d="M37 14Q108-77 139-67Q203-44 214 110L113 110Z" />
          <path fill="#2b956c" d="M156 136Q163 12 232-52Q289-67 307 138Z" />
        </g>
        <GulouGate />
      </svg>
      <svg className="park-scene" viewBox="0 0 1600 678" preserveAspectRatio="xMidYMax slice"
        aria-hidden="true" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <g id="park-tree">
            <path d="M0 0c-58-4-49-71-30-117 14-35 34-52 53-15 27 54 37 136-23 132" fill="currentColor"/>
            <path d="M0 30V-86m0 65 21-22m-21 7-18-19" stroke="#235e63" strokeWidth="6" strokeLinecap="round" fill="none"/>
          </g>
        </defs>
        {[[-490,515,1.7],[-400,530,1.2],[-280,527,1.38],[-214,527,.8],[-140,510,1.04],[452,531,1.3],[598,526,.89],[1064,524,.8],[1177,532,.83],[1684,536,.96],[1770,553,1.3],[1885,524,1.14],[1980,530,1.36],[2090,550,.85]].map(([x,y,s],i)=>
          <use key={x} className={x >= 400 && x < 1200 ? 'park-trees-near' : undefined} href="#park-tree" transform={'translate('+x+' '+y+') scale('+s+')'} color={['#30a47d','#82c579','#54bb75'][i%3]}/>)}
        <path d="M-2400 525Q-576 493-5 518Q194 534 393 516T758 535Q1035 572 1247 516Q1443 504 1610 515Q1886 538 2131 502T4000 541V688H-2400Z" fill="#9ad967"/>
        <path d="M-2400 620Q-700 520-10 568q200-2 476 29 359 25 654-8 241-35 498 1q385-15 645 22T4000 564V720H-2400" fill="#bce776"/>
        <path d="M720 516C492 568 639 614 342 691h916C961 614 1108 568 880 516Z" fill="#ffe7ab"/>
        {Array.from({length:54},(_,i)=>{
          const x=i<34?20+((i*177)%1560):i%2? -40-(i*193)%500 : 1640+(i*181)%500, y=545+(i*41)%133;
          if(x>510&&x<1090) return null;
          return i%3?<path key={i} d="M0 10-5 1m12 8 4-8" stroke="#59b664" strokeWidth="4" strokeLinecap="round" transform={'translate('+x+' '+y+')'}/>:
          <g key={i} transform={'translate('+x+' '+y+')'}><path d="M0 0v16" stroke="#26a46f" strokeWidth="4"/><path d="M-8 0H8M0-8V8" stroke={i%2?'#fffbe8':'#ff805f'} strokeWidth="11" strokeLinecap="round"/><circle r="5" fill="#ffcd4c"/></g>;
        })}
      </svg>
    </>
  );
}

// Pointer movement redraws only the interactive signs and the guide.
function ParkSignposts() {
  const [topic, setTopic] = useState<GuideTopic>();
  return (
    <nav className="park-way" aria-label="常用服务入口">
      {places.map(({ key, title, note, href }) => (
        <ShellLink key={key} className={'park-point park-point--'+key} href={href}
          onPointerEnter={event => { if (event.pointerType === 'mouse') setTopic(key); }}
          onPointerLeave={() => setTopic(undefined)}
          onFocus={event => { if (event.currentTarget.matches(':focus-visible')) setTopic(key); }} onBlur={() => setTopic(undefined)}>
          <SignArt name={key} />
          <span><strong>{title}</strong><small>{note}</small></span>
          <ArrowUpRight aria-hidden />
        </ShellLink>
      ))}
      <CampusGuide topic={topic} />
    </nav>
  );
}

export function HomeLead() {
  return (
    <div className="home-lead park">
      <div className="park-sky">
        <Campus />
        <svg className="park-sun" viewBox="-94 -94 188 188" aria-hidden>
          <circle r="56" fill="#ffda51"/>
          <g fill="#ffa66a"><ellipse cx="-31" cy="5" rx="8" ry="5"/><ellipse cx="31" cy="5" rx="8" ry="5"/></g>
          <path d="M-37-6q7-16 14 0M13-6q7-16 14 0M-19 15q16 15 31 0" fill="none" stroke="#623929" strokeWidth="5.5" strokeLinecap="round"/>
          {Array.from({length:12},(_,i)=><path key={i} d="M0-72V-86" stroke="#ffc22f" strokeWidth="8" strokeLinecap="round" transform={'rotate('+i*30+')'}/>)}
        </svg>
        <svg className="park-plane" viewBox="0 0 260 110" aria-hidden>
          <path className="park-trail" d="M2 90Q76 80 84 38C92 2 34 41 77 61Q124 85 191 30" stroke="#234a74" strokeWidth="2.5" strokeDasharray="7 7" fill="none"/>
          <path d="m154 18 100-13-65 76-2-38-33-25Z" fill="#ed384b"/>
          <path d="m254 5-67 38 1 38 15-28Z" fill="#af1a45"/>
          <path d="m254 5-58 43 48 17Z" fill="#ff7969"/>
        </svg>
        <div className="park-heading">
          <h1>今天，<em>想做点什么？</em></h1>
          <p>跟着红格格，逛逛南大红会</p>
        </div>
        <ParkSignposts />
      </div>
      <nav className="park-links" aria-label="红会与投稿">
        <ShellLink href="/about"><Heart aria-hidden />了解红会</ShellLink>
        <ShellLink href="/submit"><PenLine aria-hidden />我要投稿</ShellLink>
        <ShellLink href="/photos"><Camera aria-hidden />照片归档</ShellLink>
      </nav>
    </div>
  );
}
