/**
 * Portal content parity: the homepage narrative, its managed variants and the
 * blood aggregation must agree with the native single source. These are the
 * semantics the home route depends on, so they are locked here rather than
 * re-derived in the React port.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { HOME_CONTENT } from '../src/home-content.js';
import { MEDIA } from '../src/media-manifest.js';
import { heroSizes, framedHeroSizes, mediaFor, photoSizes } from '../src/image-source.js';
import { activityPresentation, bloodRegistrationWeek } from '../src/activity-presentation.js';
import { EVENT_CATEGORIES, eventCategory } from '../src/event-category.js';
import {
  EVENTS_SLIDES,
  OUTREACH_SLIDES,
  COMMUNITY_SLIDES,
  MATERIALS_SLIDES,
  CONSOLE_SLIDES,
} from '../src/plaza-slides.js';

test('HOME_CONTENT keeps the owner-supplied counts and every image has a variant', () => {
  assert.equal(HOME_CONTENT.slides.length, 3);
  assert.equal(HOME_CONTENT.volunteers.length, 4);
  assert.equal(HOME_CONTENT.footprints.length, 9);
  for (const item of [...HOME_CONTENT.slides, ...HOME_CONTENT.volunteers]) {
    assert.ok(MEDIA[item.image], `no managed variant for ${item.image}`);
  }
  for (const slide of HOME_CONTENT.slides) {
    assert.equal(slide.crop.sourceWidth, 900);
    assert.equal(MEDIA[slide.image].cropped, true);
  }
});

test('range footprints carry an explicit ISO day, bare months do not need one', () => {
  for (const item of HOME_CONTENT.footprints) {
    if (/[–-]/.test(item.date)) {
      assert.match(item.dateTime, /^\d{4}-\d{2}-\d{2}$/, `${item.date} needs dateTime`);
    }
  }
});

test('mediaFor resolves the manifest entry itself, and unknown sources stay undefined', () => {
  const source = HOME_CONTENT.volunteers[0].image;
  assert.equal(mediaFor(source), MEDIA[source]);
  assert.equal(mediaFor('/assets/does-not-exist.jpg'), undefined);
  assert.ok(heroSizes.includes('1040px'));
  assert.ok(photoSizes.includes('300px'));
});

test('the framed plaza hero sizes its own photograph track, not the home banner track', () => {
  // The plaza hero gives 65% of a 1360px frame to the picture; the home banner
  // gives 65% of a wider band. Sharing one sizes string would make one of them
  // download a variant far larger than the slot it paints.
  assert.notEqual(framedHeroSizes, heroSizes);
  assert.ok(framedHeroSizes.includes('(max-width: 1199px) 62vw'));
  assert.ok(framedHeroSizes.includes('(max-width: 1699px) 884px'));
  assert.ok(framedHeroSizes.endsWith('1040px'));
});

test('every plaza frame has a managed variant, an alt and a crop focus where it needs one', () => {
  const lists = { EVENTS_SLIDES, OUTREACH_SLIDES, COMMUNITY_SLIDES, MATERIALS_SLIDES, CONSOLE_SLIDES };
  assert.deepEqual(
    Object.fromEntries(Object.entries(lists).map(([name, list]) => [name, list.length])),
    { EVENTS_SLIDES: 6, OUTREACH_SLIDES: 3, COMMUNITY_SLIDES: 3, MATERIALS_SLIDES: 3, CONSOLE_SLIDES: 3 },
  );
  for (const [name, list] of Object.entries(lists)) {
    for (const slide of list) {
      assert.ok(MEDIA[slide.image], `${name}: no managed variant for ${slide.image}`);
      assert.ok(slide.alt.trim(), `${name}: ${slide.image} has no alt text`);
    }
  }
  // The activity frames are group photographs whose faces sit above centre, so
  // each one carries its own focus; the illustration-led plazas centre fine.
  for (const slide of EVENTS_SLIDES) {
    assert.match(slide.image, /^\/assets\/events-carousel\/activity-0[1-6]\.webp$/);
    assert.match(slide.position, /^50% \d{2}%$/);
  }
  for (const [slug, list] of [
    ['outreach', OUTREACH_SLIDES],
    ['community', COMMUNITY_SLIDES],
    ['materials', MATERIALS_SLIDES],
    ['console', CONSOLE_SLIDES],
  ]) {
    for (const slide of list) {
      assert.ok(slide.image.startsWith(`/assets/plaza/${slug}-`), `${slide.image} is not a ${slug} frame`);
      assert.equal(slide.position, undefined);
    }
  }
});

test('a multi-shift blood drive aggregates once per point, not once per row', () => {
  const events = [
    { name: '献血车 A', blood: true, location: '仙林', startAt: '2026-12-15T09:00', remaining: 12 },
    { name: '献血车 B', blood: true, location: '仙林', startAt: '2026-12-15T13:00', remaining: 8 },
    { name: '献血车 C', blood: true, location: '鼓楼', startAt: '2026-12-16T09:00', remaining: 0 },
    { name: '同伴教育', type: '宣教', campus: '仙林' },
  ];
  const { blood, ordinary, summary } = activityPresentation(events);
  assert.equal(blood.length, 3);
  assert.equal(ordinary.length, 1);
  assert.deepEqual(summary, { shifts: 3, points: 2, remaining: 20, dates: ['2026-12-15', '2026-12-16'] });
});

test('eventCategory classifies by blood flag, type text, then place', () => {
  assert.equal(eventCategory({ blood: true }), 'blood');
  assert.equal(eventCategory({ type: '献血车专项' }), 'blood');
  assert.equal(eventCategory({ campus: '苏州' }), 'suzhou');
  assert.equal(eventCategory({ location: '苏州校区' }), 'suzhou');
  assert.equal(eventCategory({ campus: '仙林' }), 'nanjing');
  assert.equal(eventCategory({}), 'nanjing');
  assert.deepEqual([...EVENT_CATEGORIES.map((c) => c.value)], ['', 'nanjing', 'suzhou', 'blood']);
});

test('the advertised blood week is the Monday–Sunday week after next, Beijing time', () => {
  // 20:00Z on Friday the 11th is already Saturday the 12th in Beijing.
  const week = bloodRegistrationWeek(Date.UTC(2026, 11, 11, 20, 0, 0));
  assert.deepEqual(week, { start: '2026-12-21', end: '2026-12-27' });
  const start = new Date(`${week.start}T00:00:00Z`);
  const end = new Date(`${week.end}T00:00:00Z`);
  assert.equal(start.getUTCDay(), 1);
  assert.equal((end - start) / 86400000, 6);
  // 16:00Z Sunday is Monday in Beijing: a UTC-only reading would land a week earlier.
  assert.deepEqual(bloodRegistrationWeek(Date.UTC(2026, 11, 13, 16, 0, 0)), {
    start: '2026-12-28',
    end: '2027-01-03',
  });
});