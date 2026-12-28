'use client';

/**
 * 公众投稿 —— outreach.js:1261-1410。
 *
 * §0.4：表格状态持久化沿用原生键名 `publicSubmissions`，清表格状态时同时清掉
 *       `submission` / `campaign` 两个深链参数（tableStateOptions 的 clearTargets）。
 * §0.5：`?submission=` 一次性深链，命中直接开审核抽屉；未命中是列表上方的
 *       **info notice**，不是 toast（原生如此）。
 * D1：兜底栏目顺序 `row.articleCategory || row.category`，不许反。
 * 成功后 `reload()` + `refreshTodos()`，**不关 inspector**（原生如此，public 没有 inspector）。
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Copy, ExternalLink, Eye, Inbox, Info } from 'lucide-react';
import { fullDateTime } from '@njuredcross/shared/format';
import { useFlash } from '@/components/console/flash';
import { ButtonLink } from '@/components/ui/button';
import { DataTable, type DataTableColumn } from '@/components/ui/data-table';
import { EmptyState } from '@/components/ui/empty-state';
import { Notice } from '@/components/ui/notice';
import { SkeletonRows } from '@/components/ui/skeleton';
import { StatusFor } from '@/components/ui/status-indicator';
import { useAsyncRegion } from '@/components/ui/async-region';
import type { MenuItem } from '@/components/ui/overlay';
import { tableStateOptions } from '@/lib/table-state';
import { outreachApi } from '../api';
import { CopyableId, DefinitionList, RegionShell } from '../bits';
import type { PublicSubmission, PublicSubmissionsPayload } from '../model';
import type { OutreachRegionProps } from '../dispatcher';
import { ReviewDrawer } from './review-drawer';

const SORT_KEYS = ['title', 'category', 'signature', 'contact', 'status', 'submittedAt'] as const;

export function PublicRegion({ refreshTodos, registerReload, submissionTarget, onSubmissionHandled }: OutreachRegionProps) {
  const { notify } = useFlash();
  const region = useAsyncRegion<PublicSubmissionsPayload>({ load: () => outreachApi.publicSubmissions() });
  const { reload, data } = region;
  const [reviewRow, setReviewRow] = useState<PublicSubmission | null>(null);
  const [missingTarget, setMissingTarget] = useState(false);
  const handled = useRef(false);
  const [tableState] = useState(() =>
    tableStateOptions({ prefix: 'publicSubmissions', sortKeys: SORT_KEYS, clearTargets: ['submission', 'campaign'] }),
  );

  useEffect(() => {
    registerReload(reload);
    return () => registerReload(null);
  }, [registerReload, reload]);

  const openReview = useCallback((row: PublicSubmission) => setReviewRow(row), []);

  useEffect(() => {
    if (!submissionTarget || !data || handled.current) return;
    handled.current = true;
    const id = submissionTarget.trim();
    const target = id ? data.submissions.find((row) => row.id === id) : undefined;
    if (target) openReview(target);
    else setMissingTarget(true);
    onSubmissionHandled();
  }, [submissionTarget, data, openReview, onSubmissionHandled]);

  const columns = useMemo<DataTableColumn<PublicSubmission>[]>(
    () => [
      { key: 'title', label: '标题', strong: true },
      { key: 'category', label: '类型' },
      { key: 'signature', label: '署名' },
      {
        key: 'contact',
        label: '联系人',
        value: (row) => `${row.contact} ${row.contactEmail}`,
        render: (row) => (
          <span className="outreach-contact">
            <span className="outreach-contact__name">{row.contact}</span>
            <span className="outreach-contact__email t-data">{row.contactEmail}</span>
          </span>
        ),
      },
      { key: 'status', label: '状态', render: (row) => <StatusFor value={row.status} /> },
      { key: 'submittedAt', label: '提交时间', render: (row) => fullDateTime(row.submittedAt) },
    ],
    [],
  );

  const buildRowMenu = useCallback(
    (row: PublicSubmission): MenuItem[] => [
      { label: '审核这篇投稿', icon: Eye, onSelect: () => openReview(row) },
      {
        label: '复制投稿编号',
        icon: Copy,
        onSelect: () => {
          const clipboard = navigator.clipboard;
          if (!clipboard?.writeText) {
            notify({ tone: 'warning', title: '无法访问剪贴板', message: '请手动选择文本后复制。' });
            return;
          }
          void clipboard.writeText(row.id).then(
            () => notify({ tone: 'success', title: '已复制到剪贴板', message: row.id }),
            () => notify({ tone: 'warning', title: '无法访问剪贴板', message: '请手动选择文本后复制。' }),
          );
        },
      },
    ],
    [notify, openReview],
  );

  const targetNotice = missingTarget ? (
    <Notice tone="info" icon={Info}>
      未找到这条投稿记录。
    </Notice>
  ) : null;

  return (
    <>
      <RegionShell<PublicSubmissionsPayload> region={region} errorTitle="公众投稿无法加载" skeleton={<SkeletonRows count={6} />}>
        {(payload) =>
          payload.submissions.length ? (
            <div className="stack-3">
              {targetNotice}
              <DataTable<PublicSubmission>
                columns={columns}
                rows={payload.submissions}
                getKey={(row) => row.id}
                searchPlaceholder="搜索标题、类型或正文"
                searchKeys={['title', 'category', 'excerpt']}
                countLabel={(count) => `${count} 篇投稿`}
                initialQuery={tableState.initialQuery}
                initialSort={tableState.initialSort}
                onStateChange={tableState.onStateChange}
                onRowClick={openReview}
                buildRowMenu={buildRowMenu}
              />
            </div>
          ) : (
            <div className="stack-3">
              {targetNotice}
              <EmptyState
                icon={Inbox}
                title="还没有来自公众端的投稿"
                description="同学在公众端「内容投稿」提交后会立即进入这个队列，并在通知中心标记为高优先级。"
                actions={
                  <ButtonLink href="/submit" variant="secondary" iconAfter={ExternalLink}>
                    查看公众端投稿页
                  </ButtonLink>
                }
              />
            </div>
          )
        }
      </RegionShell>

      {reviewRow ? (
        <ReviewDrawer
          config={{
            eyebrow: `公众投稿 · ${reviewRow.category}`,
            title: reviewRow.title,
            meta: (
              <DefinitionList
                items={[
                  ['投稿编号', <CopyableId key="id" value={reviewRow.id} />],
                  ['署名方式', reviewRow.signature],
                  [
                    '联系人',
                    <span key="contact" className="outreach-contact">
                      <span className="outreach-contact__name">{reviewRow.contact}</span>
                      <span className="outreach-contact__email t-data">{reviewRow.contactEmail}</span>
                    </span>,
                  ],
                  ['肖像授权', reviewRow.portraitConfirm ? '已确认' : '未涉及/未确认'],
                  ['附件', reviewRow.attachmentCount ? `${reviewRow.attachmentCount} 个（见下方附件区）` : '无'],
                  ['提交时间', fullDateTime(reviewRow.submittedAt)],
                  ['当前状态', reviewRow.status],
                ]}
              />
            ),
            content: reviewRow.content,
            attachments: { submissionId: reviewRow.id, count: reviewRow.attachmentCount },
            flow: { contentId: reviewRow.id, category: reviewRow.articleCategory || reviewRow.category },
            onSubmitted: async () => {
              await reload();
              await refreshTodos();
            },
          }}
          onClosed={() => setReviewRow(null)}
        />
      ) : null}
    </>
  );
}