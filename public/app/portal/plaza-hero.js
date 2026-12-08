import { h, icon } from '../core/dom.js';
import { prefersReducedMotion } from '../core/motion.js';
import { lightField } from '../ui/light-field.js';
import { managedImage, imageReady, mayPrefetch } from './image-source.js';

/**
 * 广场通用主视觉轮播（活动 / 宣传 / 内建 / 物资共用一套结构与动效）。
 *
 * 四个广场只在文案与影像上不同：结构、键盘可达性、暂停与自动轮播、
 * 低优先级预取、交叉淡入与失败提示都由这里统一，避免各广场风格漂移。
 * 只有首帧使用 eager/high；其余帧在展示或预取时 eager/low，不抢首屏带宽。
 * 影像走托管媒体的 srcset，桌面约 960w、窄屏 480w，不直接下载原图。
 */
const HERO_SIZES = '(max-width: 640px) 100vw, (max-width: 1280px) 70vw, 960px';
const EDITORIAL_SIZES = '(max-width: 680px) 100vw, (max-width: 1439px) 58vw, 800px';
// 工作区横幅只有 150px 高、宽度约六成页面，避免选择过大的变体。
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
} = {}) {
  // 'plaza' 是广场大图（带文案区）；'banner' 是管理端工作区的紧凑横幅（只有影像与控件）。
  const editorial = variant === 'editorial';
  const base = variant === 'banner' ? 'workspace-hero' : 'events-hero';
  const part = name => `${base}__${name}`;
  const items = slides.length ? slides : [{ alt: '' }];
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const reduceMotion = editorial ? prefersReducedMotion : () => reduced.matches;
  const prefetched = new Map();
  let current = 0, paused = editorial && reduceMotion(), hovered = false, timer, fadeTimer, request = 0;
  let enteringFrame;

  const art = h('div', { class: part('art') });
  const dots = h('div', { class: part('dots'), role: 'group', aria: { label: '选择轮播页' } });
  const caption = editorial ? h('span', { class: part('caption') }) : null;
  const counter = editorial ? h('span', { class: part('counter'), aria: { hidden: 'true' } }) : null;
  const pause = h('button', {
    type: 'button', class: part('pause'),
    on: { click: () => { setPaused(!paused); schedule(); } },
  });
  function setPaused(value) {
    paused = value;
    const label = paused ? '播放轮播' : '暂停轮播';
    if (editorial) {
      pause.setAttribute('aria-label', label);
      pause.title = label;
      pause.replaceChildren(icon(paused ? 'play' : 'pause', 'ico ico--sm'));
    } else {
      pause.textContent = label;
    }
  }
  setPaused(paused);
  // 横幅嵌在「活动操作工作区」内部：播报改用 log 角色，避免与页面自己的
  // role=status（保存状态等）在同一区域里重名。
  const liveRole = variant === 'banner' ? 'log' : 'status';
  const announce = h('span', { class: 'sr-only', role: liveRole, aria: { live: 'polite' } });
  const placeholder = () => h('div', { class: part('placeholder') },
    h('img', { src: '/assets/nju-red-cross-emblem-128.webp', alt: '', width: 96, height: 96 }),
    h('span', { class: part('placeholder-title'), text: copy.placeholderTitle || '校园里的每一份善意' }),
    h('small', { text: editorial ? '活动影像' : '活动影像 · 客照待传' }));
  const missing = h('p', { class: part('missing'), role: liveRole, text: '这张影像暂未加载' });

  function buildSlide(slide, { priority = false, prefetch = false } = {}) {
    const image = managedImage(slide.image, {
      alt: slide.alt, priority,
      loading: prefetch || editorial ? 'eager' : undefined,
      fetchpriority: prefetch ? 'low' : undefined,
      sizes: variant === 'banner' ? BANNER_SIZES : editorial ? EDITORIAL_SIZES : HERO_SIZES,
      vars: { 'hero-position': slide.position || 'center' },
      onFailure: () => {
        if (!editorial || art.firstElementChild !== image || art.childElementCount !== 1) return;
        commit(placeholder());
        art.append(missing);
      },
    });
    if (!image.width) { image.width = 1920; image.height = 1280; }
    return image;
  }
  function commit(next, animate = false) {
    clearTimeout(fadeTimer);
    if (enteringFrame) {
      art.replaceChildren(enteringFrame);
      enteringFrame.classList.remove('is-visible');
      delete enteringFrame.dataset.heroEntering;
      enteringFrame = null;
    }
    if (caption) caption.textContent = next.alt || '活动影像';
    missing.remove();
    art.removeAttribute('aria-busy');
    const previous = [...art.children];
    if (!animate || !previous.length || reduceMotion() || variant === 'banner') {
      art.replaceChildren(next);
      return;
    }
    // Overlap the two frames for one --dur-crossfade, then drop the old one.
    // Both frames stay in the art container, so a missing image never blanks it.
    enteringFrame = next;
    next.dataset.heroEntering = '';
    art.append(next);
    requestAnimationFrame(() => { if (enteringFrame === next) next.classList.add('is-visible'); });
    fadeTimer = setTimeout(() => {
      previous.forEach(child => child.remove());
      next.classList.remove('is-visible');
      delete next.dataset.heroEntering;
      enteringFrame = null;
    }, editorial ? 220 : CROSSFADE_MS);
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
    if (!slide.image) commit(placeholder(), true);
    else {
      const next = prefetched.get(current) || buildSlide(slide, { priority: !art.childElementCount });
      prefetched.delete(current);
      if (!art.childElementCount) commit(next);
      else {
        // 下一张到达前保留当前影像；不再等待 decode()，避免慢链路换帧停顿。
        art.setAttribute('aria-busy', 'true');
        imageReady(next).then(() => { if (node.isConnected && ticket === request) commit(next, true); })
          .catch(() => {
            if (!node.isConnected || ticket !== request) return;
            // 加载失败：保留当前影像，只给出可感知的提示。
            art.removeAttribute('aria-busy');
            art.append(missing);
          });
      }
    }
    if (counter) counter.textContent = `${current + 1} / ${items.length}`;
    [...dots.children].forEach((dot, i) => dot.setAttribute('aria-current', String(i === current)));
    if (manual) {
      announce.textContent = `第 ${current + 1} 张，共 ${items.length} 张${slide.alt ? `：${slide.alt}` : ''}`;
      schedule();
    }
    prefetchNext();
  }
  function schedule() {
    clearInterval(timer);
    if (!paused && !hovered && !document.hidden && items.length > 1
      && (editorial || (!node.contains(document.activeElement) && !reduced.matches))) {
      timer = setInterval(() => show(current + 1), intervalMs);
    }
  }
  const onVisibility = () => { if (document.hidden) clearInterval(timer); else schedule(); };
  const onMotionChange = () => {
    if (editorial && reduceMotion()) setPaused(true);
    schedule();
  };
  document.addEventListener('visibilitychange', onVisibility);
  reduced.addEventListener('change', onMotionChange);
  const motionObserver = editorial ? new MutationObserver(onMotionChange) : null;
  motionObserver?.observe(document.documentElement, { attributeFilter: ['data-motion'] });

  dots.append(...items.map((_, i) => h('button', {
    type: 'button', aria: { label: `切换到第 ${i + 1} 张` }, on: { click: () => show(i, true) },
  })));

  const copyChildren = [
    label ? h('p', { class: part('eyebrow'), text: label }) : null,
    h('h1', {}, ...(copy.titleLines ? copy.titleLines.map(line => h('span', { text: line })) : [copy.title || ''])),
    copy.motto ? h('p', { class: part('motto'), text: copy.motto }) : null,
    copy.description ? h('p', { class: part('description'), text: copy.description }) : null,
    actions.length ? h('div', { class: 'events-hero__actions' }, ...actions) : null,
  ].filter(Boolean);

  const arrow = (direction, label, step) => h('button', {
    type: 'button', class: `${part('arrow')} ${part('arrow')}--${direction}`, aria: { label },
    on: { click: () => show(current + step, true) },
  }, icon(step < 0 ? 'chevronLeft' : 'chevronRight', 'ico'));
  const prev = arrow('prev', '上一张', -1), next = arrow('next', '下一张', 1);
  const controls = editorial
    ? h('div', { class: part('controls'), role: 'group', aria: { label: '轮播控制' } },
      h('div', { class: part('caption-line') }, caption, counter),
      h('div', { class: part('control-buttons') }, pause, prev, dots, next))
    : h('div', { class: part('controls') }, pause, dots);

  const node = h('section', {
    class: variant === 'banner' ? base : `${base} plaza-hero${editorial ? ' events-hero--editorial' : ''}`,
    aria: { label: ariaLabel || (label ? `${label}精选` : '工作区影像'), roledescription: '轮播' },
    data: { plazaHero: '' },
    on: {
      mouseenter: () => { hovered = true; clearInterval(timer); },
      mouseleave: () => { hovered = false; schedule(); },
      focusin: event => {
        if (editorial && (event.target !== pause || pause.matches(':focus-visible'))) setPaused(true);
        clearInterval(timer);
      },
      focusout: event => { if (!node.contains(event.relatedTarget)) schedule(); },
      keydown: event => {
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
        event.preventDefault();
        show(current + (event.key === 'ArrowLeft' ? -1 : 1), true);
        if (editorial) setPaused(true);
        clearInterval(timer);
      },
    },
  }, art,
  variant === 'plaza' ? h('div', { class: `${part('light-field-layer')}`, aria: { hidden: 'true' } }, lightField({ className: `${part('light-field')}`, quiet: true })) : null,
  // 横幅模式不渲染文案区：工作区标题已经由页面自己给出。
  variant === 'banner' ? null : h('div', { class: part('copy') }, ...copyChildren),
  editorial ? null : prev, editorial ? null : next, controls, announce);

  show(0);
  schedule();
  return { node, dispose: () => {
    clearInterval(timer);
    clearTimeout(fadeTimer);
    document.removeEventListener('visibilitychange', onVisibility);
    reduced.removeEventListener('change', onMotionChange);
    motionObserver?.disconnect();
    prefetched.clear();
  } };
}
