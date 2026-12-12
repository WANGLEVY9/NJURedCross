'use client';

/**
 * 分类统计子视图（切片 C 独占）—— 原生 activity-statistics.js:9-38
 *
 * `?statistics=1` 在目录逻辑之前分派到这里（activity-workspace-page.js:60）。
 * 它是**独立页面形状**：自己的 PageHead、「返回活动管理」（丢掉全部 query）、
 * `aria-live="polite"` 内容区。无 props，路径自己读（§6.4 冻结签名）。
 *
 * 首屏 GET activity-statistics → result.{criterion,groups,totals}；点 group 内
 * item → GET ?tag=<name> → 在已有内容**下方追加**明细块，先移除旧块（:16-17）。
 * 序列守卫照搬 :13/:21/:34，卸载时 sequence++（原生 dispose）。
 *
 * §3.6：合成后端 `management-tools` 不返回 activityStatistics、本接口直接 404。
 * 入口隐藏由切片 A 的能力门控负责；**深链必须给出可见 ErrorState + 重试**，
 * 不是白屏、不是静默。这个 404 是预期缺口，不得当作缺陷去「修」。
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import { usePathname } from 'next/navigation';
import { int } from '@njuredcross/shared/format';
import { ConsoleLink } from '@/components/console/console-link';
import { Button, buttonVariants } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { Notice } from '@/components/ui/notice';
import { PageHead } from '@/components/ui/panel';
import { SkeletonRows } from '@/components/ui/skeleton';
import { useAsyncRegion } from '@/components/ui/async-region';
import type { ErrorLike } from '@/lib/api';
import { RankedBars } from './charts';
import {
  readActivityStatistics,
  type ActivityStatisticsPayload,
  type StatisticsDetailRow,
  type StatisticsMetricRow,
} from './roster-api';

/** 原生 :6 的口径文案，逐字保留。 */
function metricText(row: StatisticsMetricRow): string {
  return `实际举办活动数 ${int(row.held)} · 报名人数 ${int(row.applicants)} · 实际参与人次 ${int(row.participations)}`;
}

const CRITERION_SUFFIX = '。报名人数按同一活动中的人员去重，实际参与人次按已核验的报名行计数。';

/** 同口径三指标的紧凑读法：总计 tiles 与分组 chips 共用，数值一律 numeric sans。 */
function MetricChips({ row }: { row: StatisticsMetricRow }): ReactElement {
  return (
    <span className="ac-stat__chips">
      <span className="ac-stat__chip">
        举办 <b>{int(row.held)}</b>
      </span>
      <span className="ac-stat__chip">
        报名 <b>{int(row.applicants)}</b>
      </span>
      <span className="ac-stat__chip">
        参与 <b>{int(row.participations)}</b>
      </span>
    </span>
  );
}

interface DetailState {
  tag: string;
  rows: StatisticsDetailRow[];
}

export function ActivityStatisticsView(): ReactElement {
  const pathname = usePathname();
  const load = useCallback(() => readActivityStatistics(), []);
  const { data, error, loading, loaded, reload } = useAsyncRegion<ActivityStatisticsPayload>({ load });

  const [detail, setDetail] = useState<DetailState | null>(null);
  const [detailError, setDetailError] = useState<ErrorLike | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const sequence = useRef(0);

  // 原生 dispose:()=>{sequence++}：卸载后迟到的响应一律丢弃。
  useEffect(
    () => () => {
      sequence.current += 1;
    },
    [],
  );

  const loadTag = useCallback(async (tag: string) => {
    const current = ++sequence.current;
    // 先移除旧明细块再挂占位（原生 :16-17 的 remove + append）。
    setDetail({ tag, rows: [] });
    setDetailError(null);
    setDetailLoading(true);
    try {
      const payload = await readActivityStatistics(tag);
      if (current !== sequence.current) return;
      setDetail({ tag, rows: payload.result.details ?? [] });
    } catch (caught) {
      if (current !== sequence.current) return;
      setDetailError(caught as ErrorLike);
    } finally {
      if (current === sequence.current) setDetailLoading(false);
    }
  }, []);

  const result = data?.result;
  const groups = useMemo(() => result?.groups ?? [], [result]);

  return (
    <div className="wspad ac-stat stack-3">
      <PageHead
        title="分类统计"
        actions={
          <ConsoleLink href={pathname} className={buttonVariants({ variant: 'secondary' })}>
            返回活动管理
          </ConsoleLink>
        }
      />
      <div className="stack-3" aria-live="polite">
        {loading && !loaded ? <SkeletonRows count={5} /> : null}
        {error ? <ErrorState title="分类统计加载失败" error={error} onRetry={() => void reload()} /> : null}
        {result ? (
          <>
            <Notice tone="info">{`${result.criterion}${CRITERION_SUFFIX}`}</Notice>
            <dl className="ac-stat__totals">
              <div className="ac-stat__metric">
                <dt>实际举办活动数</dt>
                <dd>{int(result.totals.held)}</dd>
              </div>
              <div className="ac-stat__metric">
                <dt>报名人数</dt>
                <dd>{int(result.totals.applicants)}</dd>
              </div>
              <div className="ac-stat__metric">
                <dt>实际参与人次</dt>
                <dd>{int(result.totals.participations)}</dd>
              </div>
            </dl>
            {groups.length ? (
              <>
                <section className="ac-stat__overview" aria-label="分类举办概览">
                  <h3 className="t-h3 text-ink">分类举办概览</h3>
                  <RankedBars
                    data={groups.map((group) => ({
                      label: group.name ?? '未命名',
                      value: Number(group.held) || 0,
                      extra: `${int(group.applicants)} 人报名 · ${int(group.participations)} 人次参与`,
                    }))}
                  />
                </section>
                {groups.map((group) => (
                  <details key={group.name} className="ac-stat__group">
                    <summary className="ac-stat__summary">
                      <span className="ac-stat__name">{group.name ?? ''}</span>
                      <MetricChips row={group} />
                    </summary>
                    <ul className="ac-stat__items">
                      {(group.items ?? []).map((item) => (
                        <li key={item.name}>
                          <Button variant="ghost" onClick={() => void loadTag(item.name ?? '')}>
                            <span className="ac-stat__item-name">{item.name ?? ''}</span>
                            <span className="ac-stat__item-metrics">{metricText(item)}</span>
                          </Button>
                        </li>
                      ))}
                    </ul>
                  </details>
                ))}
              </>
            ) : (
              <EmptyState title="暂无分类统计" description="当前口径下没有可分组的活动。" />
            )}
            {detail ? (
              <div className="ac-stat__detail stack-2" data-statistics-detail="" aria-live="polite">
                <h3 className="t-h3 text-ink">{`${detail.tag} · 活动明细`}</h3>
                {detailLoading ? <p className="t-secondary text-muted">正在加载活动明细…</p> : null}
                {detailError ? (
                  <ErrorState title="活动明细加载失败" error={detailError} onRetry={() => void loadTag(detail.tag)} />
                ) : null}
                {!detailLoading && !detailError ? (
                  detail.rows.length ? (
                    <ul className="ac-stat__items">
                      {detail.rows.map((row) => (
                        <li key={row.id} className="ac-stat__item">
                          <ConsoleLink
                            href={`${pathname}?event=${encodeURIComponent(row.id)}`}
                            className={buttonVariants({ variant: 'ghost' })}
                          >
                            {row.name || '查看活动'}
                          </ConsoleLink>
                          <p className="t-caption text-muted">
                            {[row.date, metricText(row)].filter(Boolean).join(' · ')}
                          </p>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <EmptyState title="此分类暂无活动" />
                  )
                ) : null}
              </div>
            ) : null}
          </>
        ) : null}
      </div>
    </div>
  );
}