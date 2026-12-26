/**
 * Category quick filter — port of portal/events-showcase.js:23-34.
 *
 * The seven marks are the organisational axis (ACTIVITY_CATEGORY_OPTIONS), not
 * the region/blood axis. Clicking is a toggle: the selected category clears
 * itself (events.js:42), and `aria-pressed` carries the state so it is never
 * colour alone. Descriptions keep their title attribute for the ellipsis case.
 */
import { LayoutGrid } from 'lucide-react';
import { ACTIVITY_CATEGORY_OPTIONS } from '@njuredcross/shared/activity-taxonomy';
import { ActivityEmblem } from './activity-emblem';

const DESCRIPTIONS: Record<string, string> = {
  主席团专项: '凝聚骨干力量',
  博爱中心: '传递人道关怀',
  生命中心: '守护生命健康',
  综事中心: '共建有序校园',
  一加助残专项: '携手温暖同行',
  献血车专项: '汇聚热血力量',
  排班专项: '协力值守校园',
};

export function EventsCategories({ value, onSelect }: { value: string; onSelect: (category: string) => void }) {
  return (
    <nav id="activity-finder" className="events-categories" aria-label="活动类别快捷筛选">
      <button type="button" className="events-category" data-category="" aria-pressed={!value} onClick={() => onSelect('')}>
        <LayoutGrid className="activity-emblem" aria-hidden />
        <strong>全部类别</strong>
        <span>浏览各类活动</span>
      </button>
      {ACTIVITY_CATEGORY_OPTIONS.map((category) => (
        <button
          key={category}
          type="button"
          className="events-category"
          data-category={category}
          aria-pressed={category === value}
          onClick={() => onSelect(category)}
        >
          <ActivityEmblem category={category} />
          <strong>{category}</strong>
          <span title={DESCRIPTIONS[category]}>{DESCRIPTIONS[category]}</span>
        </button>
      ))}
    </nav>
  );
}