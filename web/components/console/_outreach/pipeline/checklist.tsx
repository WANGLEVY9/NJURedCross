'use client';

/**
 * 审核检查清单 —— outreach.js:157-247。
 *
 * 勾 = 该项已确认合格。三重信号（方框填实 + 行底色 + 常驻「已确认」标签），
 * 不靠颜色单独承载状态。头部总进度条 + 「已确认 n/N」，组头分组计数。
 *
 * CSP：进度条宽度走 CSS 自定义属性 `--w`（`useCssVars`），不写 style={{}}。
 * D2：这里只维护「勾选集合」；两个端点的清单形状不同，由调用方分别组装。
 */
import { useMemo, type RefObject } from 'react';
import { AlertCircle, Check, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/controls';
import { useCssVars } from '@/lib/use-css-vars';
import type { ChecklistItem } from '../model';

export function ReviewChecklist({
  items,
  checked,
  onToggle,
  onAll,
  error,
  slotRef,
}: {
  items: readonly ChecklistItem[];
  checked: ReadonlySet<string>;
  onToggle: (id: string, on: boolean) => void;
  onAll: (on: boolean) => void;
  error?: string | null;
  slotRef?: RefObject<HTMLDivElement | null>;
}) {
  const groups = useMemo(() => {
    const map = new Map<string, ChecklistItem[]>();
    for (const item of items) {
      const bucket = map.get(item.category);
      if (bucket) bucket.push(item);
      else map.set(item.category, [item]);
    }
    return [...map.entries()];
  }, [items]);

  const total = items.length;
  const done = checked.size;
  const complete = total > 0 && done === total;
  const percentage = total ? Math.round((done / total) * 100) : 0;
  const fillRef = useCssVars<HTMLElement>({ w: `${percentage}%` });

  if (!total) return null;

  return (
    <div className="stack-3" ref={slotRef}>
      <div className="checklist">
        <div className="checklist__head">
          <div className="stack-1">
            <p className="checklist__title">审核检查清单</p>
            <p className="checklist__sub">{`勾选即代表该项已确认合格；共 ${total} 项，分 ${groups.length} 组。`}</p>
          </div>
          <span className="checklist__count t-data" aria-live="polite" data-complete={complete}>
            <b>{`${done} / ${total}`}</b>
            <small>{complete ? ' · 已全部确认' : ' 项已确认'}</small>
          </span>
        </div>
        <div
          className="checklist__meter"
          role="progressbar"
          aria-label="检查项确认进度"
          aria-valuemin={0}
          aria-valuemax={total}
          aria-valuenow={done}
          data-complete={complete}
        >
          <i className="checklist__fill" ref={fillRef} />
        </div>
        <div className="checklist__actions">
          <Button variant="ghost" size="sm" icon={Check} onClick={() => onAll(true)}>
            全部确认
          </Button>
          <Button variant="ghost" size="sm" icon={X} onClick={() => onAll(false)}>
            清空
          </Button>
        </div>

        {groups.map(([category, rows]) => {
          const groupDone = rows.filter((item) => checked.has(item.id)).length;
          return (
            <section className="checklist__group" key={category}>
              <div className="checklist__group-head">
                <span className="checklist__group-title">{category}</span>
                <span className="checklist__group-count t-data" data-complete={groupDone === rows.length}>
                  {`${groupDone}/${rows.length}`}
                </span>
                <span className="checklist__rule" aria-hidden />
              </div>
              <div className="checklist__items">
                {rows.map((item) => {
                  const on = checked.has(item.id);
                  return (
                    <div className="check--review" data-checked={on} key={item.id}>
                      <Checkbox
                        name={`chk-${item.id}`}
                        label={item.item}
                        description={item.standard}
                        checked={on}
                        onCheckedChange={(value) => onToggle(item.id, value === true)}
                      />
                      {/* 标签常驻 DOM（占位不跳动），显隐由 CSS 的 opacity 负责。 */}
                      <span className="check__tag" aria-hidden>
                        已确认
                      </span>
                    </div>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>
      <p role="alert" aria-live="polite" className="t-caption flex items-center gap-1.5 text-error" hidden={!error}>
        {error ? (
          <>
            <AlertCircle aria-hidden className="size-3.5" />
            <span>{error}</span>
          </>
        ) : null}
      </p>
    </div>
  );
}