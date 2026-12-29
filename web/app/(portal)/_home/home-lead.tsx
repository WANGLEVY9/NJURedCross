'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowUpRight, ArrowRight, ChevronDown, Check, Search, MapPin, Droplet } from 'lucide-react';
import { CampusGuide, type GuideTopic } from '@/components/portal/campus-guide';
import { useAsyncRegion } from '@/components/ui/async-region';
import { ShellLink } from '@/components/shell/shell-link';
import { request } from '@/lib/api';
import { useClientRoutable } from '@/lib/link-target';
import { PUBLIC_EVENTS } from '@/lib/public-reads';
import { HomeAlbum } from './home-album';
import { GameIcon, KitIcon, LetterIcon, PhotosIcon, RegistrationIcon } from './home-art';

const shortcuts = [
  { text: '查询报名', href: '/status', icon: RegistrationIcon, topic: 'status' },
  { text: '借用物资', href: '/materials/borrow', icon: KitIcon, topic: 'borrow' },
  { text: '我要投稿', href: '/submit', icon: LetterIcon, topic: undefined },
  { text: '照片归档', href: '/photos', icon: PhotosIcon, topic: undefined },
  { text: '校园桌游', href: '/community#games', icon: GameIcon, topic: 'games' },
] as const;

// This optional filter shares the existing public request with the plaza.
// It must not fetch the catalogue just to render the homepage.
async function loadCampuses() {
  const body = await request<{ events?: { campus?: string; status?: string }[] }>(PUBLIC_EVENTS);
  return [...new Set((body.events ?? [])
    .filter(event => event.status === '报名中')
    .map(event => event.campus)
    .filter((name): name is string => Boolean(name)))];
}

function CampusFilter({ campus, select }: { campus: string; select: (name: string) => void }) {
  const options = useAsyncRegion({ load: loadCampuses, lazy: true });
  const wrap = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const dismiss = (event: PointerEvent) => {
      if (event.target instanceof Node && !wrap.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener('pointerdown', dismiss);
    return () => document.removeEventListener('pointerdown', dismiss);
  }, [open]);

  function close() {
    setOpen(false);
    trigger.current?.focus();
  }

  return (
    <div ref={wrap} className="station-filter"
      onBlur={event => { if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpen(false); }}
      onKeyDown={event => {
        if (open && event.key === 'Escape') { event.stopPropagation(); event.preventDefault(); close(); }
      }}>
      <button ref={trigger} type="button" aria-expanded={open} aria-controls="station-campuses"
        onClick={() => { if (!open) void options.reload(); setOpen(!open); }}>
        <MapPin aria-hidden /><span>{campus || '全部校区'}</span><ChevronDown aria-hidden />
      </button>
      <div id="station-campuses" role="group" aria-label="选择报名校区" className="station-picker" hidden={!open}>
        {['', ...(options.data ?? [])].map(value => (
          <button type="button" key={value} aria-pressed={value === campus}
            onClick={() => { select(value); close(); }}>
            {value || '全部校区'}{value === campus && <Check aria-hidden />}
          </button>
        ))}
        {options.loading && !options.loaded && <p role="status">正在获取校区…</p>}
        {options.loaded && !options.data?.length && <p role="status">暂时没有分校区的报名活动。</p>}
        {(options.error || options.refreshError) && (
          <button type="button" onClick={() => void options.reload()}>获取校区失败，重试</button>
        )}
      </div>
    </div>
  );
}

function FindActivity() {
  const router = useRouter();
  const routesToPlaza = useClientRoutable('/events');
  const [campus, setCampus] = useState('');
  const [keyword, setKeyword] = useState('');

  function search(event: FormEvent<HTMLFormElement>) {
    // Leave the GET form intact for a destination handled by the native shell.
    if (!routesToPlaza) return;
    event.preventDefault();
    const query = new URLSearchParams();
    if (keyword.trim()) query.set('q', keyword.trim());
    if (campus) query.set('campus', campus);
    const encodedQuery = query.toString();
    const url = '/events' + (encodedQuery ? '?' + encodedQuery : '') + '#activity-finder';
    router.push(url);
  }

  return (
    <div className="station-find">
      <form role="search" aria-label="查找开放报名的活动" action="/events#activity-finder" onSubmit={search}>
        <input type="hidden" name="campus" value={campus} />
        <CampusFilter campus={campus} select={setCampus} />
        <label>
          <Search aria-hidden />
          <input name="q" type="search" value={keyword} onChange={event => setKeyword(event.target.value)}
            placeholder="搜索活动、地点" aria-label="搜索活动、地点" autoComplete="off" />
        </label>
        <button type="submit">找活动<ArrowRight aria-hidden /></button>
      </form>
      <div className="station-browse">
        <ShellLink href="/events?status=all#activity-finder">查看全部活动 <ArrowUpRight aria-hidden /></ShellLink>
        <ShellLink href="/events?category=blood#activity-finder"><Droplet aria-hidden />献血车排班</ShellLink>
        <ShellLink href="/about">了解红会 <ArrowUpRight aria-hidden /></ShellLink>
      </div>
    </div>
  );
}

function AlbumDecor() {
  return (
    <svg className="station-strokes" viewBox="0 0 740 550" aria-hidden="true">
      <path d="M65 242C-28 332 21 446 178 481 384 538 718 471 710 289 703 129 427 11 179 69"
        fill="none" stroke="#f75443" strokeWidth="39"/>
      <path d="M212 497Q552 577 695 411" fill="none" stroke="#bb1830" strokeWidth="3.5" strokeLinecap="round" />
      <path d="M561 55C516-3 673-18 710 138" fill="none" stroke="#ffbf42" strokeWidth="14" strokeLinecap="round" />
      <g fill="none" stroke="#cd2036" strokeWidth="9" strokeLinecap="round">
        <path d="M105 90 79 61M138 72l-4-34M79 127l-38-11"/>
      </g>
      <path d="M688 372q4 39 43 44-39 3-43 41-6-38-43-41 37-6 43-44Z" fill="#ffb121" />
    </svg>
  );
}

export function HomeLead() {
  const [topic, setTopic] = useState<GuideTopic>();
  return (
    <div className="home-lead station">
      <div className="station-wrap shell-container">
        <div className="station-title">
          <div className="station-overline"><i aria-hidden />人道 · 博爱 · 奉献</div>
          <h1>在南大，<br />一起<em>做志愿
            <svg viewBox="0 0 260 21" aria-hidden="true">
              <path d="M3 16Q131-11 258 13C172 7 67 11 2 21Z" fill="#ffac26" />
            </svg>
          </em><span>。</span></h1>
        </div>
        <FindActivity />
        <div className="station-photo">
          <AlbumDecor />
          <HomeAlbum />
        </div>
        <CampusGuide topic={topic} />
        <nav className="station-links" aria-label="常用服务入口">
          {shortcuts.map(({ text, href, icon: Icon, topic: pose }) => (
            <ShellLink href={href} key={href}
              onMouseEnter={() => setTopic(pose)} onMouseLeave={() => setTopic(undefined)}
              onFocus={() => setTopic(pose)} onBlur={() => setTopic(undefined)}>
              <Icon />
              <strong>{text}</strong>
              <ArrowUpRight aria-hidden />
            </ShellLink>
          ))}
        </nav>
      </div>
    </div>
  );
}
