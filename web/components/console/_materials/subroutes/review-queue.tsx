'use client';

/**
 * 归还核对 / 入库申请核对共享队列（S3 独占）—— spec §3.5
 *
 * 两页同构，一个组件 + 两份配置（review-config.ts）。原生结构：
 * materialServices('intake') → pageHead → asyncRegion(panel)。
 *
 * - MR:27 / MB:27 `registrationReady === false` → 整个面板换成 neutral Notice。
 * - MR:16 / MB:16 状态筛选是客户端过滤（队列本身一次性读全）。
 * - D6/D7 交给 AsyncRegion：首屏骨架、刷新失败保留数据并在下方追加可重试错误。
 * - 列表容器与行用本 slice 自己的 `.mt-review-*`（原生叫 material-finance-*，
 *   与报销域同名但是独立样式，spec §3.5 明确归 S3 的 sheet）。
 */
import { useState, type ReactElement } from 'react';
import { CONSOLE_ICONS, FALLBACK_ICON } from '@/components/console/icons';
import { ServicesNav } from '../services-nav';
import { AsyncRegion, ReloadAction } from '@/components/ui/async-region';
import { Badge } from '@/components/ui/badge';
import { Button, ButtonLink } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Field } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { PageHead, Panel } from '@/components/ui/panel';
import { SkeletonRows } from '@/components/ui/skeleton';
import type { ReviewConfig } from './review-config';
import { ReviewDrawer } from './review-drawer';
import type { MaterialsReviewRecord, ReviewQueuePayload } from '../api';
import { REVIEW_STATUS_LABELS } from './review-model';

const InboxIcon = CONSOLE_ICONS.inbox ?? FALLBACK_ICON;

interface ReviewPanelProps {
  config: ReviewConfig;
  data: ReviewQueuePayload;
  reload: () => Promise<void>;
}

function ReviewPanel({ config, data, reload }: ReviewPanelProps): ReactElement {
  const [filter, setFilter] = useState('pending');
  const [selected, setSelected] = useState<MaterialsReviewRecord | null>(null);
  const labels = REVIEW_STATUS_LABELS[config.variant];
  const records = data.records ?? [];
  const items = filter ? records.filter((record) => record.status === filter) : records;

  // MR:27 / MB:27 —— 未开放时整个面板换成提示，不显示筛选与列表。
  if (data.registrationReady === false) {
    return <Notice tone="neutral">该项登记尚未开放，请联系物资负责人完成配置。</Notice>;
  }

  return (
    <>
      <Panel
        className="mt-review-panel"
        actions={
          <div className="row-3 row-wrap mt-review-toolbar">
            <Field
              label={config.filterLabel}
              name={config.filterName}
              value={filter}
              options={[
                { value: 'pending', label: labels.pending },
                { value: '', label: '全部' },
                { value: 'approved', label: labels.approved },
                { value: 'rejected', label: labels.rejected },
              ]}
              onInput={(event) => setFilter(event.target.value)}
            />
            <ReloadAction reload={reload} label={config.refreshLabel} />
          </div>
        }
      >
        {items.length ? (
          <div className="mt-review-list">
            {items.map((record) => (
              <div className="mt-review-row" key={record.id}>
                <div className="mt-review-row__body">
                  <div className="row-3 row-wrap">
                    <b className="t-secondary t-strong">{`${record.name} · ${record.quantity} ${record.unit}`}</b>
                    <Badge tone={record.status === 'pending' ? 'warning' : 'neutral'}>
                      {config.variant === 'returns' && record.syncPending ? '已记账，状态待同步' : labels[record.status]}
                    </Badge>
                  </div>
                  <p className="t-secondary t-muted">{config.subtitle(record)}</p>
                  <p className="t-caption t-faint">{record.code}</p>
                </div>
                <Button variant="secondary" onClick={() => setSelected(record)}>
                  {record.status === 'pending' ? config.pendingAction : '查看记录'}
                </Button>
              </div>
            ))}
          </div>
        ) : (
          <EmptyState icon={InboxIcon} title={config.emptyTitle} description={config.emptyDescription} />
        )}
      </Panel>
      {selected ? (
        <ReviewDrawer
          key={selected.id}
          open
          record={selected}
          config={config}
          onDone={() => void reload()}
          onOpenChange={(next) => {
            if (!next) setSelected(null);
          }}
        />
      ) : null}
    </>
  );
}

export function ReviewQueue({ config }: { config: ReviewConfig }): ReactElement {
  return (
    <div className="wspad mt-review">
      <ServicesNav active="intake" />
      <PageHead
        label={config.head.label}
        title={config.head.title}
        description={config.head.description}
        actions={
          <ButtonLink variant="secondary" href={config.head.actionHref}>
            {config.head.actionLabel}
          </ButtonLink>
        }
      />
      <AsyncRegion<ReviewQueuePayload>
        load={config.load}
        errorTitle="核对队列无法加载"
        skeleton={<SkeletonRows count={6} />}
      >
        {(data, { reload }) => <ReviewPanel config={config} data={data} reload={reload} />}
      </AsyncRegion>
    </div>
  );
}