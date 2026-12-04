import { h, setVars } from '../core/dom.js';
import { managedImage, mediaFor, heroSizes, photoSizes } from './image-source.js';

export function articleLink(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' ? url.href : null;
  } catch { return null; }
}

export function photo(item, className = '', { priority = false, crop = true } = {}) {
  const frame = h('div', { class: `home-photo ${className}` });
  const placeholder = () => {
    frame.dataset.imageState = 'failed';
    frame.replaceChildren(h('span', { class: 'home-photo__empty', text: '活动影像待更新' }));
  };
  if (!item?.image) placeholder();
  const region = item?.crop;
  const applyCrop = () => {
    if (!crop || !region || ![region.x, region.y, region.width, region.height, region.sourceWidth].every(Number.isFinite) || region.width <= 0 || region.height <= 0) return;
    frame.classList.add('home-photo--crop');
    setVars(frame, { '--photo-ratio': String(region.width / region.height), '--photo-width': `${region.sourceWidth / region.width * 100}%`, '--photo-left': `${-region.x / region.width * 100}%`, '--photo-top': `${-region.y / region.height * 100}%` });
  };
  if (item?.image) frame.append(managedImage(item.image, { alt: item.title || '红会活动影像', priority, sizes: priority ? heroSizes : photoSizes, onFailure: placeholder, onFallback: applyCrop }));
  if (!mediaFor(item?.image)?.cropped) applyCrop();
  return frame;
}

// The strip shows the selected slide plus one neighbour on each side, so the
// track carries two clones at either end: stepping past the last real slide
// lands on a clone, which is then swapped back to its real twin without a
// transition. That keeps the rotation moving in one direction forever instead of
// sending a slide back across the whole stage.
const CLONES = 2;
const REACH = 2;

export function homeCarousel() {
  let slides = [], items = [], current = 0, pos = CLONES;
  let timer = null, snapTimer = null, stopped = false;
  let hovered = false, focused = false, disposed = false;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const stage = h('div', { class: 'home-banner__stage' });
  const dots = h('div', { class: 'home-banner__dots', aria: { label: '选择轮播图片' } });
  const counter = h('span', { class: 'sr-only', aria: { live: 'off' } });
  const pause = h('button', { type: 'button', class: 'home-banner__pause', text: '暂停轮播', on: { click: () => { stopped = !stopped; pause.textContent = stopped ? '播放轮播' : '暂停轮播'; schedule(); } } });
  const control = (label, step) => h('button', { type: 'button', class: `home-banner__arrow home-banner__arrow--${step < 0 ? 'prev' : 'next'}`, aria: { label }, on: { click: () => move(step) } },
    h('svg', { viewBox: '0 0 24 24', aria: { hidden: 'true' } }, h('polyline', { points: step < 0 ? '15,6 9,12 15,18' : '9,6 9,12 15,18' })));
  const prev = control('上一张图片', -1), next = control('下一张图片', 1);
  const mayPlay = () => !disposed && slides.length > 1 && !stopped && !hovered && !focused && !document.hidden && !reduced.matches;
  function schedule() {
    clearTimeout(timer);
    timer = null;
    if (mayPlay()) timer = setTimeout(() => {
      timer = null;
      // Preferences can change before their queued change event is delivered.
      if (mayPlay()) move(1);
    }, 6500);
  }
  function contentFor(item, image) {
    const link = articleLink(item.link);
    return link ? h('a', { href: link, target: '_blank', rel: 'noopener noreferrer', aria: { label: `${item.title}（在新窗口打开）` } }, image) : image;
  }
  function sync() {
    [...dots.children].forEach((dot, i) => dot.setAttribute('aria-pressed', String(i === current)));
    counter.textContent = slides.length ? `${current + 1} / ${slides.length}` : '';
  }
  function apply(animate) {
    items.forEach((node, index) => {
      const offset = Math.max(-REACH, Math.min(REACH, index - pos));
      if (!animate) node.style.transition = 'none';
      node.dataset.offset = String(offset);
      const isCentre = offset === 0;
      node.setAttribute('aria-hidden', String(!isCentre));
      node.inert = !isCentre;
    });
    if (!animate) {
      // Commit the jump before the transition comes back, or the snap would be
      // animated across the stage instead of being invisible.
      void stage.offsetWidth;
      items.forEach(node => { node.style.transition = ''; });
    }
    sync();
  }
  function move(step) {
    if (slides.length < 2 || disposed) return;
    clearTimeout(snapTimer);
    snapTimer = null;
    pos += step;
    current = (((pos - CLONES) % slides.length) + slides.length) % slides.length;
    apply(true);
    if (pos < CLONES || pos > CLONES + slides.length - 1) {
      snapTimer = setTimeout(() => {
        snapTimer = null;
        if (disposed) return;
        pos = CLONES + current;
        apply(false);
      }, 760);
    }
    schedule();
  }
  function show(index) {
    if (!slides.length || disposed) return;
    clearTimeout(snapTimer);
    snapTimer = null;
    current = (index + slides.length) % slides.length;
    pos = CLONES + current;
    apply(false);
    schedule();
  }
  const node = h('section', { class: 'home-banner', aria: { label: '红会活动影像轮播', roledescription: '轮播图' }, on: {
    mouseenter: () => { hovered = true; schedule(); }, mouseleave: () => { hovered = false; schedule(); },
    focusin: () => { focused = true; schedule(); }, focusout: event => { focused = node.contains(event.relatedTarget); schedule(); },
  } }, stage, prev, next, dots, pause, counter);
  const visibility = () => schedule();
  document.addEventListener('visibilitychange', visibility);
  reduced.addEventListener('change', visibility);
  return { node, update(next) {
    if (disposed) return;
    clearTimeout(timer);
    clearTimeout(snapTimer);
    slides = next.filter(item => item.image).slice(0, 8);
    const multiple = slides.length > 1;
    for (const element of [prev, next, dots, pause]) element.hidden = !multiple;
    dots.replaceChildren(...slides.map((item, i) => h('button', { type: 'button', aria: { label: `第 ${i + 1} 张：${item.title}`, pressed: 'false' }, on: { click: () => show(i) } })));
    if (!slides.length) {
      items = [];
      current = 0;
      pos = CLONES;
      stage.replaceChildren(h('div', { class: 'home-banner__frame', 'data-offset': '0' }, photo(null)));
      sync();
      return;
    }
    const order = multiple ? [...slides.slice(-CLONES), ...slides, ...slides.slice(0, CLONES)] : slides;
    const centre = Math.min(CLONES, order.length - 1);
    // The frame is a fixed-ratio window that object-fit already crops, and the
    // stored region is measured against the optimized asset. Replaying it on a
    // fallback original would leave the frame partly uncovered, so the banner
    // slides never take it.
    items = order.map((item, index) => h('div', { class: 'home-banner__frame' }, contentFor(item, photo(item, '', { priority: index === centre, crop: false }))));
    stage.replaceChildren(...items);
    current = 0;
    pos = multiple ? CLONES : 0;
    apply(false);
    schedule();
  }, dispose() { disposed = true; clearTimeout(timer); clearTimeout(snapTimer); document.removeEventListener('visibilitychange', visibility); reduced.removeEventListener('change', visibility); } };
}
