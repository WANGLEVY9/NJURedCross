import { h, icon, setVars } from '../core/dom.js';
import { button } from '../ui/primitives.js';
import { managedImage, mediaFor, heroSizes, photoSizes } from './image-source.js';

export function articleLink(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' ? url.href : null;
  } catch { return null; }
}

export function photo(item, className = '', { priority = false, crop = true, sizes = null } = {}) {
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
  if (item?.image) frame.append(managedImage(item.image, { alt: item.title || '红会活动影像', priority, sizes: sizes || (priority ? heroSizes : photoSizes), onFailure: placeholder, onFallback: applyCrop }));
  if (!mediaFor(item?.image)?.cropped) applyCrop();
  return frame;
}

export function homeCarousel() {
  let slides = [], items = [], current = 0;
  let timer = null, stopped = false;
  let hovered = false, focused = false, disposed = false;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const stage = h('div', { class: 'home-banner__stage' });
  const counter = h('span', { class: 'home-banner__counter' });
  const captionText = h('span', { class: 'home-banner__caption-text' });
  const caption = h('a', { class: 'home-banner__caption', target: '_blank', rel: 'noopener noreferrer' },
    h('span', { class: 'home-banner__caption-label', text: '红会影像' }), captionText, icon('external', 'ico'));
  const announce = h('span', { class: 'sr-only', role: 'status', aria: { live: 'polite' } });
  const pause = h('button', { type: 'button', class: 'home-banner__pause', text: '暂停轮播', on: { click: () => { stopped = !stopped; pause.textContent = stopped ? '播放轮播' : '暂停轮播'; schedule(); } } });
  const control = (label, step) => h('button', { type: 'button', class: `home-banner__arrow home-banner__arrow--${step < 0 ? 'prev' : 'next'}`, aria: { label }, on: { click: () => move(step) } }, icon(step < 0 ? 'chevronLeft' : 'chevronRight', 'ico'));
  const prev = control('上一张图片', -1), next = control('下一张图片', 1);
  const controls = h('div', { class: 'home-banner__controls' }, prev, counter, next, h('span', { class: 'home-banner__control-divider', aria: { hidden: 'true' } }), pause);
  const captionBar = h('div', { class: 'home-banner__caption-bar' }, caption, controls);
  const copy = h('div', { class: 'home-banner__copy' },
    h('div', { class: 'home-banner__copy-main' },
      h('p', { class: 'home-banner__eyebrow', text: 'NJU RED CROSS · 校园人道行动' }),
      h('h1', null, '让善意，', h('br'), '在南大发生'),
      h('p', { class: 'home-banner__motto', text: '人道 · 博爱 · 奉献' })),
    h('div', { class: 'home-banner__copy-footer' },
      h('p', { class: 'home-banner__description', text: '从一次报名、一次陪伴开始，让每一份青年热情都有回应。' }),
      h('div', { class: 'home-banner__actions' },
        button({ label: '参与活动', href: '/events', variant: 'primary', iconAfter: 'arrowRight' }),
        button({ label: '了解红会', href: '/community', variant: 'secondary', iconAfter: 'arrowRight' }))));

  const mayPlay = () => !disposed && slides.length > 1 && !stopped && !hovered && !focused && !document.hidden && !reduced.matches;
  function schedule() {
    clearTimeout(timer);
    timer = null;
    if (mayPlay()) timer = setTimeout(() => {
      timer = null;
      if (mayPlay()) move(1);
    }, 6500);
  }
  function contentFor(item, image) {
    const link = articleLink(item.link);
    return link ? h('a', { href: link, target: '_blank', rel: 'noopener noreferrer', aria: { label: `${item.title}（在新窗口打开）` } }, image) : image;
  }
  function sync(manual = false) {
    const item = slides[current];
    items.forEach((node, index) => {
      const active = index === current;
      node.dataset.offset = active ? '0' : index < current ? '-1' : '1';
      node.setAttribute('aria-hidden', String(!active));
      node.inert = !active;
    });
    counter.textContent = slides.length ? `${String(current + 1).padStart(2, '0')} / ${String(slides.length).padStart(2, '0')}` : '';
    counter.setAttribute('aria-label', slides.length ? `第 ${current + 1} 张，共 ${slides.length} 张` : '');
    const link = articleLink(item?.link);
    captionText.textContent = item?.title || '红会活动影像';
    caption.title = captionText.textContent;
    if (link) {
      caption.href = link;
      caption.setAttribute('aria-label', `${captionText.textContent}（在新窗口打开）`);
    } else {
      caption.removeAttribute('href');
      caption.removeAttribute('aria-label');
    }
    if (manual && item) announce.textContent = `第 ${current + 1} 张，共 ${slides.length} 张：${item.title}`;
  }
  function show(index, manual = false) {
    if (!slides.length || disposed) return;
    current = (index + slides.length) % slides.length;
    sync(manual);
    schedule();
  }
  function move(step) {
    if (slides.length < 2 || disposed) return;
    show(current + step, true);
  }
  const node = h('section', { class: 'home-banner home-banner--framed', aria: { label: '红会活动影像轮播', roledescription: '轮播图' }, on: {
    mouseenter: () => { hovered = true; schedule(); }, mouseleave: () => { hovered = false; schedule(); },
    focusin: () => { focused = true; schedule(); }, focusout: event => { focused = node.contains(event.relatedTarget); schedule(); },
    keydown: event => {
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      event.preventDefault();
      move(event.key === 'ArrowLeft' ? -1 : 1);
    },
  } }, copy, stage, captionBar, announce);
  const visibility = () => schedule();
  document.addEventListener('visibilitychange', visibility);
  reduced.addEventListener('change', visibility);
  return { node, update(nextSlides) {
    if (disposed) return;
    clearTimeout(timer);
    slides = nextSlides.filter(item => item.image).slice(0, 8);
    const multiple = slides.length > 1;
    for (const element of [prev, next, pause]) element.hidden = !multiple;
    current = 0;
    items = slides.length
      ? slides.map((item, index) => h('div', { class: 'home-banner__frame' }, contentFor(item, photo(item, '', { priority: index === 0, sizes: heroSizes }))))
      : [h('div', { class: 'home-banner__frame' }, photo(null))];
    stage.replaceChildren(...items);
    sync();
    schedule();
  }, dispose() { disposed = true; clearTimeout(timer); document.removeEventListener('visibilitychange', visibility); reduced.removeEventListener('change', visibility); } };
}
