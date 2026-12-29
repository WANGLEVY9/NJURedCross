'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowUpRight, ArrowRight, ChevronDown, Check, Search, MapPin, Droplet } from 'lucide-react';
import { useAsyncRegion } from '@/components/ui/async-region';
import { ShellLink } from '@/components/shell/shell-link';
import { request } from '@/lib/api';
import { useClientRoutable } from '@/lib/link-target';
import { PUBLIC_EVENTS } from '@/lib/public-reads';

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
      onBlur={event => {
        const next = event.relatedTarget;
        // A WebKit click on a button can focus the surrounding main element
        // before click fires. Outside pointer presses are handled separately.
        if (next && next !== event.currentTarget.closest('main') && !event.currentTarget.contains(next)) setOpen(false);
      }}
      onKeyDown={event => {
        if (open && event.key === 'Escape') { event.stopPropagation(); event.preventDefault(); close(); }
      }}>
      <button ref={trigger} type="button" aria-expanded={open} aria-controls="station-campuses"
        onClick={event => {
          // WebKit does not give a clicked button focus. Keep Escape and Tab in this picker.
          event.currentTarget.focus({ preventScroll: true });
          if (!open) void options.reload();
          setOpen(!open);
        }}>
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

export function FindActivity() {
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
      <h2>找一场志愿活动</h2>
      <p>选个校区，看看有哪些活动正在招募。</p>
      <form role="search" aria-label="查找开放报名的活动" action="/events#activity-finder" onSubmit={search}>
        <input type="hidden" name="campus" value={campus} />
        <CampusFilter campus={campus} select={setCampus} />
        <label>
          <Search aria-hidden />
          <input name="q" type="search" value={keyword} onChange={event => setKeyword(event.target.value)}
            placeholder="活动名称或地点" aria-label="搜索活动、地点" autoComplete="off" />
        </label>
        <button type="submit">找活动<ArrowRight aria-hidden /></button>
      </form>
      <div className="station-browse">
        <ShellLink href="/events?status=all#activity-finder">查看全部活动 <ArrowUpRight aria-hidden /></ShellLink>
        <ShellLink href="/events?category=blood#activity-finder"><Droplet aria-hidden />献血车排班</ShellLink>
      </div>
    </div>
  );
}
