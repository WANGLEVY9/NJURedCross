import { h, icon } from '../core/dom.js';
import { lightField } from '../ui/light-field.js';
import { managedImage, imageReady, mayPrefetch } from './image-source.js';

/**
 * 广场通用主视觉轮播（活动 / 宣传 / 内建 / 物资共用一套结构与动效）。
 *
 * 四个广场默认使用 framed 分栏、标题底栏与页码；管理端 banner 保留紧凑结构。
 * 键盘可达性、暂停与自动轮播、低优先级预取、交叉淡入与失败提示统一实现。
 * 只有首帧使用 eager/high；其余帧在展示或预取时 eager/low，不抢首屏带宽。
 * 影像走托管媒体的 srcset，按实际照片轨宽度选择变体，不直接下载原图。
 */
const HERO_SIZES = '(max-width: 640px) 100vw, (max-width: 1280px) 70vw, 960px';
const FRAMED_HERO_SIZES = '(max-width: 640px) calc(100vw - 34px), (max-width: 1199px) 62vw, (max-width: 1699px) 884px, 1040px';
// 工作区横幅只有 150px 高、宽度约六成页面：按更小的展示宽度声明，避免取过大变体。
const BANNER_SIZES = '(max-width: 640px) 100vw, (max-width: 1280px) 60vw, 960px';
const CROSSFADE_MS = 420;

export function plazaHero({
  label = '',
  ariaLabel = '',
  slides = [],
  copy = {},
  actions = [],
  intervalMs = 6500,
  variant = 'plaza',
  framed = variant === 'plaza',
} = {}) {
  // 'plaza' 是广场大图（带文案区）；'banner' 是管理端工作区的紧凑横幅（只有影像与控件）。
  const base = variant === 'banner' ? 'workspace-hero' : 'events-hero';
  const part = name => `${base}__${name}`;
  const items = slides.length ? slides : [{ alt: '' }];
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const prefetched = new Map();
  let current = 0, paused = false, hovered = false, timer, fadeTimer, request = 0;

  const art = h('div', { class: part('art') });
  const dots = framed ? null : h('div', { class: part('dots'), aria: { label: '选择轮播页' } });
  const pause = h('button', {
    type: 'button', class: part('pause'), text: '暂停轮播',
    on: { click: () => { paused = !paused; pause.textContent = paused ? '播放轮播' : '暂停轮播'; schedule(); } },
  });
  const previous = h('button', { type: 'button', class: `${part('arrow')} ${part('arrow')}--prev`, aria: { label: '上一张' }, on: { click: () => show(current - 1, true) } }, icon('chevronLeft', 'ico'));
  const next = h('button', { type: 'button', class: `${part('arrow')} ${part('arrow')}--next`, aria: { label: '下一张' }, on: { click: () => show(current + 1, true) } }, icon('chevronRight', 'ico'));
  const caption = h('span', { class: part('caption-text') });
  const counter = h('span', { class: part('counter') });
  const controls = framed
    ? h('div', { class: part('controls') }, previous, counter, next, h('span', { class: part('control-divider'), aria: { hidden: 'true' } }), pause)
    : h('div', { class: part('controls') }, pause, dots);
  const captionBar = framed ? h('div', { class: part('caption-bar') }, h('p', { class: part('caption') }, caption), controls) : null;
  // 横幅嵌在「活动操作工作区」内部：播报改用 log 角色，避免与页面自己的
  // role=status（保存状态等）在同一区域里重名。
  const liveRole = variant === 'banner' ? 'log' : 'status';
  const announce = h('span', { class: 'sr-only', role: liveRole, aria: { live: 'polite' } });
  const placeholder = () => h('div', { class: part('placeholder') },
    h('img', { src: '/assets/nju-red-cross-emblem-128.webp', alt: '', width: 96, height: 96 }),
    h('span', { class: part('placeholder-title'), text: copy.placeholderTitle || '校园里的每一份善意' }),
    h('small', { text: '活动影像 · 客照待传' }));
  const missing = h('p', { class: part('missing'), role: liveRole, text: '这张影像暂未加载' });

  function buildSlide(slide, { priority = false, prefetch = false } = {}) {
    const image = managedImage(slide.image, {
      alt: slide.alt, priority,
      loading: prefetch ? 'eager' : undefined,
      fetchpriority: prefetch ? 'low' : undefined,
      sizes: variant === 'banner' ? BANNER_SIZES : framed ? FRAMED_HERO_SIZES : HERO_SIZES,
      vars: { 'hero-position': slide.position || 'center' },
    });
    if (!image.width) { image.width = 1920; image.height = 1280; }
    return image;
  }
  function commit(next, animate = false, slide = null) {
    missing.remove();
    art.removeAttribute('aria-busy');
    if (framed && slide) {
      caption.textContent = slide.alt || copy.placeholderTitle || '活动影像';
      caption.parentElement.title = caption.textContent;
      counter.textContent = `${String(current + 1).padStart(2, '0')} / ${String(items.length).padStart(2, '0')}`;
      counter.setAttribute('aria-label', `第 ${current + 1} 张，共 ${items.length} 张`);
    }
    const previous = [...art.children];
    if (!animate || !previous.length || reduced.matches || variant === 'banner') {
      art.replaceChildren(next);
      return;
    }
    // Overlap the two frames for one --dur-crossfade, then drop the old one.
    // Both frames stay in the art container, so a missing image never blanks it.
    next.dataset.heroEntering = '';
    art.append(next);
    requestAnimationFrame(() => next.classList.add('is-visible'));
    clearTimeout(fadeTimer);
    fadeTimer = setTimeout(() => {
      previous.forEach(child => child.remove());
      next.classList.remove('is-visible');
      delete next.dataset.heroEntering;
    }, CROSSFADE_MS);
  }
  function prefetchNext() {
    if (items.length < 2 || !mayPrefetch()) return;
    const index = (current + 1) % items.length;
    if (prefetched.has(index) || !items[index].image) return;
    const warm = buildSlide(items[index], { prefetch: true });
    prefetched.set(index, warm);
    void imageReady(warm).catch(() => prefetched.delete(index));
  }
  function show(index, manual = false) {
    current = (index + items.length) % items.length;
    const ticket = ++request;
    const slide = items[current];
    if (!slide.image) commit(placeholder(), true, slide);
    else {
      const next = prefetched.get(current) || buildSlide(slide, { priority: !art.childElementCount });
      prefetched.delete(current);
      if (!art.childElementCount) commit(next, false, slide);
      else {
        // 下一张到达前保留当前影像；不再等待 decode()，避免慢链路换帧停顿。
        art.setAttribute('aria-busy', 'true');
        imageReady(next).then(() => { if (node.isConnected && ticket === request) commit(next, true, slide); })
          .catch(() => {
            if (!node.isConnected || ticket !== request) return;
            // 加载失败：保留当前影像，只给出可感知的提示。
            art.removeAttribute('aria-busy');
            art.append(missing);
          });
      }
    }
    if (dots) [...dots.children].forEach((dot, i) => dot.setAttribute('aria-current', String(i === current)));
    if (manual) {
      announce.textContent = `第 ${current + 1} 张，共 ${items.length} 张${slide.alt ? `：${slide.alt}` : ''}`;
      schedule();
    }
    prefetchNext();
  }
  function schedule() {
    clearInterval(timer);
    if (!paused && !hovered && !document.hidden && !node.contains(document.activeElement)
      && !reduced.matches && items.length > 1) {
      timer = setInterval(() => show(current + 1), intervalMs);
    }
  }
  const onVisibility = () => { if (document.hidden) clearInterval(timer); else schedule(); };
  document.addEventListener('visibilitychange', onVisibility);

  if (dots) dots.append(...items.map((_, i) => h('button', {
    type: 'button', aria: { label: `切换到第 ${i + 1} 张` }, on: { click: () => show(i, true) },
  })));

  const description = copy.description ? h('p', { class: part('description'), text: copy.description }) : null;
  const actionGroup = actions.length ? h('div', { class: 'events-hero__actions' }, ...actions) : null;
  const copyChildren = [
    label ? h('p', { class: part('eyebrow'), text: label }) : null,
    h('h1', { text: copy.title || '' }),
    copy.motto ? h('p', { class: part('motto'), text: copy.motto }) : null,
    framed ? null : description,
    framed ? null : actionGroup,
  ].filter(Boolean);
  const copyFooter = framed ? h('div', { class: part('copy-footer') }, description, actionGroup) : null;
  const copyNode = variant === 'banner' ? null : h('div', { class: part('copy') }, ...copyChildren);

  const node = h('section', {
    class: variant === 'banner' ? base : `${base} plaza-hero${framed ? ` ${base}--framed` : ''}`,
    aria: { label: ariaLabel || (label ? `${label}精选` : '工作区影像'), roledescription: '轮播' },
    data: { plazaHero: '' },
    on: {
      mouseenter: () => { hovered = true; clearInterval(timer); },
      mouseleave: () => { hovered = false; schedule(); },
      focusin: () => clearInterval(timer),
      focusout: event => { if (!node.contains(event.relatedTarget)) schedule(); },
      keydown: event => {
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
        event.preventDefault();
        show(current + (event.key === 'ArrowLeft' ? -1 : 1), true);
        clearInterval(timer);
      },
    },
  }, art,
  variant === 'banner' ? null : h('div', { class: `${part('light-field-layer')}`, aria: { hidden: 'true' } }, lightField({ className: `${part('light-field')}`, quiet: true })),
  // 横幅模式不渲染文案区：工作区标题已经由页面自己给出。
  copyNode,
  copyFooter,
  ...(framed ? [captionBar] : [previous, next, controls]), announce);

  show(0);
  schedule();
  return { node, dispose: () => {
    clearInterval(timer);
    clearTimeout(fadeTimer);
    document.removeEventListener('visibilitychange', onVisibility);
    prefetched.clear();
  } };
}
