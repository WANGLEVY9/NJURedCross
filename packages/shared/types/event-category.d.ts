import type { PublicEvent } from './activity-presentation';

export type EventCategoryId = '' | 'nanjing' | 'suzhou' | 'blood';

export interface EventCategoryOption {
  value: EventCategoryId;
  label: string;
}

export declare const EVENT_CATEGORIES: readonly EventCategoryOption[];
export declare function eventCategory(event: PublicEvent): Exclude<EventCategoryId, ''>;