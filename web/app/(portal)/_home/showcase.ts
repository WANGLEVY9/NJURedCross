import { HOME_CONTENT, type ArticleCoverCrop } from '@njuredcross/shared/home-content';
import type { PhotoItem } from '@/components/media/home-photo';

export interface HomeBannerSlide {
  image?: string;
  title?: string;
  link?: string;
  crop?: ArticleCoverCrop;
}

/** Only an absolute https URL survives; http/ javascript: degrade to plain content. */
export function articleLink(value?: string | null): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' ? url.href : null;
  } catch {
    return null;
  }
}

export interface ShowcaseItem {
  coverUrl?: string;
  title?: string;
  link?: string;
  date?: string;
  dateTime?: string;
  dateLabel?: string;
  detail?: string;
  group?: string;
}

export interface ShowcaseGroup {
  name?: string;
  items?: ShowcaseItem[];
}

export interface ShowcasePayload {
  boards?: { posts?: { groups?: ShowcaseGroup[] } };
  groups?: ShowcaseGroup[];
}

export interface HomeStory {
  date?: string;
  dateTime?: string;
  dateLabel?: string;
  title?: string;
  detail?: string;
  link?: string;
}

export function flattenShowcase(payload: ShowcasePayload): ShowcaseItem[] {
  const groups = payload.boards?.posts?.groups || payload.groups || [];
  return groups.flatMap((group) => (group.items || []).map((item) => ({ ...item, group: group.name })));
}

export const storyDate = (item: { dateTime?: string; date?: string }) =>
  String(item.dateTime || item.date || '').replaceAll('.', '-');

/**
 * Editorial content wins whenever it is configured; the showcase service is
 * only a fallback, so a missing showcase never blanks a section.
 */
export function deriveHomeModel(items: ShowcaseItem[]): {
  slides: HomeBannerSlide[];
  photos: PhotoItem[];
  stories: HomeStory[];
} {
  const slides: HomeBannerSlide[] = HOME_CONTENT.slides.length
    ? HOME_CONTENT.slides
    : items.filter((item) => item.coverUrl).map((item) => ({ ...item, image: item.coverUrl }));
  const photos: PhotoItem[] = HOME_CONTENT.volunteers.length
    ? HOME_CONTENT.volunteers
    : items.filter((item) => item.group === '志愿者风采' && item.coverUrl).map((item) => ({ ...item, image: item.coverUrl }));
  const stories: HomeStory[] = HOME_CONTENT.footprints.length
    ? HOME_CONTENT.footprints
    : items.filter((item) => ['活动总结', '红会足迹'].includes(item.group ?? ''));
  return { slides, photos, stories };
}