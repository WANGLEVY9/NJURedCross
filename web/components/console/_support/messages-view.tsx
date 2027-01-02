'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { LucideIcon } from 'lucide-react';
import { fullDateTime, relative } from '@njuredcross/shared/format';
import { Badge, type BadgeTone } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Field, type FieldHandle } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { PageHead, SectionHead } from '@/components/ui/panel';
import { Segmented } from '@/components/ui/segmented';
import { SkeletonRows } from '@/components/ui/skeleton';
import { Drawer, confirmAction, useDrawerDraft, type OverlayController } from '@/components/ui/overlay';
import { useAsyncRegion } from '@/components/ui/async-region';
import { request } from '@/lib/api';
import { shake } from '@/lib/motion';
import { CONSOLE_ICONS, FALLBACK_ICON } from '../icons';
import { useFlash } from '../flash';
import { readMessages, saveMessage, setMessageStatus, type MessageItem, type MessageStatus, type MessagesPayload } from './messages-api';
import { SupportRegion, supportFailure, useSupportPaint } from './support-bits';

const PlusIcon = CONSOLE_ICONS.plus ?? FALLBACK_ICON;
const RefreshIcon = CONSOLE_ICONS.refresh ?? FALLBACK_ICON;
const QuoteIcon = CONSOLE_ICONS.quote ?? FALLBACK_ICON;
const CheckIcon = CONSOLE_ICONS.check ?? FALLBACK_ICON;
const SendIcon = CONSOLE_ICONS.send ?? FALLBACK_ICON;
const ClockIcon = CONSOLE_ICONS.clock ?? FALLBACK_ICON;
const ArrowDownIcon = CONSOLE_ICONS.arrowDown ?? FALLBACK_ICON;

const STATUS_ICON: Record<string, LucideIcon> = {
  已发布: CONSOLE_ICONS.check ?? FALLBACK_ICON,
  草稿: CONSOLE_ICONS.edit ?? FALLBACK_ICON,
  已下架: CONSOLE_ICONS.arrowDown ?? FALLBACK_ICON,
};

const STATUS_TONE: Record<string, BadgeTone> = { 已发布: 'success', 草稿: 'warning', 已下架: 'neutral' };

const FILTERS = ['已发布', '草稿', '已下架', '全部'].map((value) => ({ value, label: value }));

/* --------------------------------------------------------------------------
   千纸鹤寄语审核 — the homepage queue (lib/community/cranes.js). Submissions
   always land as 待审核; only 已发布 rows reach the homepage, and 下架 pulls a
   row back out. Review changes the state and nothing else.
   -------------------------------------------------------------------------- */

const CRANE_ROOT = '/api/community/cranes';

type CraneStatus = '待审核' | '已发布' | '已下架';

interface CraneItem {
  id: string;
  content: string;
  author: string;
  source?: string;
  status: CraneStatus;
  createdAt?: string;
  updatedAt?: string;
}

interface CranesPayload {
  ok: boolean;
  ready: boolean;
  items: CraneItem[];
}

const CRANE_FILTERS = ['待审核', '已发布', '已下架', '全部'].map((value) => ({ value, label: value }));

const CRANE_STATUS_TONE: Record<string, BadgeTone> = { 待审核: 'warning', 已发布: 'success', 已下架: 'neutral' };

const CRANE_STATUS_ICON: Record<string, LucideIcon> = {
  待审核: ClockIcon,
  已发布: CheckIcon,
  已下架: ArrowDownIcon,
};

function readCranes(): Promise<CranesPayload> {
  return request<CranesPayload>(CRANE_ROOT);
}

/** cranes.js — moderation sends the target state only; content and 署名 stay untouched. */
function setCraneStatus(id: string, status: CraneStatus): Promise<{ ok: boolean }> {
  return request<{ ok: boolean }>(`${CRANE_ROOT}/${encodeURIComponent(id)}`, { method: 'PATCH', body: { status } });
}

function shakeField(handle: FieldHandle | null): void {
  shake((handle?.control?.closest('[data-slot="field"]') as HTMLElement | null) ?? null);
}

function MessageCard({
  item,
  onEdit,
  onToggle,
}: {
  item: MessageItem;
  onEdit: (item: MessageItem) => void;
  onToggle: (item: MessageItem) => void;
}) {
  const published = item.status === '已发布';
  return (
    <article className="message-wall__item" data-status={item.status}>
      <header className="message-wall__head">
        <Badge tone={STATUS_TONE[item.status] ?? 'neutral'} icon={STATUS_ICON[item.status] ?? FALLBACK_ICON}>
          {item.status}
        </Badge>
        <QuoteIcon aria-hidden className="message-wall__mark" />
      </header>
      <blockquote className="message-wall__content">{item.content}</blockquote>
      <footer className="message-wall__footer">
        <div className="message-wall__byline">
          <b className="message-wall__author">{item.author}</b>
          <p className="t-caption t-muted message-wall__source">{item.source || '未填写来源'}</p>
        </div>
        <div className="message-wall__actions">
          <Button variant="secondary" size="sm" onClick={() => onEdit(item)}>
            编辑
          </Button>
          <Button variant="secondary" size="sm" onClick={() => onToggle(item)}>
            {published ? '下架' : '发布'}
          </Button>
        </div>
      </footer>
    </article>
  );
}

function MessageDrawer({
  open,
  item,
  onOpenChange,
  onSaved,
}: {
  open: boolean;
  item: MessageItem | null;
  onOpenChange: (open: boolean) => void;
  onSaved: () => void;
}) {
  const { notify } = useFlash();
  const [controller, setController] = useState<OverlayController | null>(null);
  const [content, setContent] = useState('');
  const [author, setAuthor] = useState('');
  const [source, setSource] = useState('');
  const [errors, setErrors] = useState<{ content?: string; author?: string }>({});
  const [busy, setBusy] = useState(false);

  const contentRef = useRef<FieldHandle | null>(null);
  const authorRef = useRef<FieldHandle | null>(null);
  const busyRef = useRef(false);
  const draftRef = useRef<unknown>(null);
  const itemRef = useRef(item);

  useLayoutEffect(() => {
    itemRef.current = item;
  });

  // Reset on open, not on close: the close guard is still reading the draft
  // while the drawer animates out.
  useEffect(() => {
    if (!open) return;
    const row = itemRef.current;
    setContent(row?.content || '');
    setAuthor(row?.author || '');
    setSource(row?.source || '');
    setErrors({});
    setBusy(false);
    busyRef.current = false;
  }, [open]);

  useLayoutEffect(() => {
    draftRef.current = { content, author, source };
    busyRef.current = busy;
  });
  const guard = useDrawerDraft(controller, { readFields: () => draftRef.current, isBusy: () => busyRef.current });

  const submit = async () => {
    const next: { content?: string; author?: string } = {};
    if (!content.trim()) next.content = '留言内容不能为空';
    if (!author.trim()) next.author = '署名不能为空';
    setErrors(next);
    if (next.content) {
      shakeField(contentRef.current);
      contentRef.current?.focus();
      return;
    }
    if (next.author) {
      shakeField(authorRef.current);
      authorRef.current?.focus();
      return;
    }
    setBusy(true);
    busyRef.current = true;
    try {
      await saveMessage(item?.id ?? null, { content, author, source });
      guard?.markSaved();
      notify({ tone: 'success', title: '留言已保存' });
      onSaved();
    } catch (error) {
      notify(supportFailure(error, '留言未保存'));
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  return (
    <Drawer
      open={open}
      onOpenChange={onOpenChange}
      onController={setController}
      eyebrow="红会留言墙"
      title={item?.id ? '编辑留言' : '新增留言'}
      footer={
        <>
          <span className="flex-1" />
          <Button variant="ghost" disabled={busy} onClick={() => void controller?.close()}>
            取消
          </Button>
          <Button variant="primary" icon={CheckIcon} loading={busy} onClick={submit}>
            {item?.id ? '保存修改为草稿' : '保存草稿'}
          </Button>
        </>
      }
    >
      <div className="message-drawer">
        <Notice tone="neutral">修改后保存为草稿，确认内容后再发布。</Notice>
        <Field
          ref={contentRef}
          name="content"
          label="留言内容"
          multiline
          rows={5}
          maxLength={1000}
          required
          value={content}
          placeholder="填写真实留言，最多 1000 字"
          error={errors.content ?? null}
          onInput={(event) => setContent(event.target.value)}
        />
        <Field
          ref={authorRef}
          name="author"
          label="署名"
          required
          value={author}
          error={errors.author ?? null}
          onInput={(event) => setAuthor(event.target.value)}
        />
        <Field
          name="source"
          label="来源"
          value={source}
          placeholder="活动、日期或出处（选填）"
          onInput={(event) => setSource(event.target.value)}
        />
      </div>
    </Drawer>
  );
}

function CraneCard({
  item,
  busy,
  disabled,
  onReview,
}: {
  item: CraneItem;
  busy: boolean;
  disabled: boolean;
  onReview: (item: CraneItem, status: CraneStatus) => void;
}) {
  const published = item.status === '已发布';
  return (
    <article className="crane-review__item" data-status={item.status}>
      <header className="crane-review__head">
        <Badge tone={CRANE_STATUS_TONE[item.status] ?? 'neutral'} icon={CRANE_STATUS_ICON[item.status] ?? FALLBACK_ICON}>
          {item.status}
        </Badge>
        <SendIcon aria-hidden className="crane-review__mark" />
      </header>
      <blockquote className="crane-review__content">{item.content}</blockquote>
      <footer className="crane-review__footer">
        <div className="crane-review__byline">
          <b className="crane-review__author">{item.author || '一位南大志愿者'}</b>
          <p className="t-caption t-muted crane-review__meta">
            <span title={fullDateTime(item.createdAt)}>提交 {relative(item.createdAt)}</span>
            {published || item.status === '已下架' ? (
              <span title={fullDateTime(item.updatedAt)}>· 审核 {relative(item.updatedAt)}</span>
            ) : null}
          </p>
        </div>
        <div className="crane-review__actions">
          {published ? null : (
            <Button variant="primary" size="sm" icon={CheckIcon} loading={busy} disabled={disabled} onClick={() => onReview(item, '已发布')}>
              通过
            </Button>
          )}
          {item.status === '已下架' ? null : (
            <Button variant="secondary" size="sm" icon={ArrowDownIcon} loading={busy} disabled={disabled} onClick={() => onReview(item, '已下架')}>
              下架
            </Button>
          )}
        </div>
      </footer>
    </article>
  );
}

function CraneReviewSection() {
  const { notify } = useFlash();
  const [filter, setFilter] = useState('待审核');
  const [busyId, setBusyId] = useState<string | null>(null);
  const region = useAsyncRegion<CranesPayload>({ load: readCranes });
  const { reload } = region;
  const ready = region.data?.ready ?? false;

  const review = useCallback(
    async (item: CraneItem, status: CraneStatus) => {
      const publishing = status === '已发布';
      const confirmed = await confirmAction({
        title: `${publishing ? '通过' : '下架'}这条寄语？`,
        description: publishing
          ? '通过后寄语会展示在首页「让善意，乘风而行」的纸鹤上。'
          : '下架后立即从首页移除，内容仍保留在审核列表里。',
        confirmLabel: publishing ? '通过' : '下架',
      });
      if (!confirmed) return;
      setBusyId(item.id);
      try {
        await setCraneStatus(item.id, status);
        notify({ tone: 'success', title: publishing ? '寄语已发布' : '寄语已下架' });
        await reload();
      } catch (error) {
        notify(supportFailure(error, '寄语状态未更新'));
      } finally {
        setBusyId(null);
      }
    },
    [notify, reload],
  );

  return (
    <section className="crane-review-section" aria-label="千纸鹤寄语审核">
      <SectionHead
        label="首页千纸鹤"
        title="千纸鹤寄语审核"
        description="会员在首页写下的寄语先进入待审核；通过后才会化作首页的纸鹤，下架后立即从首页移除。"
        actions={
          <Button variant="secondary" icon={RefreshIcon} onClick={() => void reload()}>
            刷新
          </Button>
        }
      />
      <SupportRegion region={region} errorTitle="千纸鹤寄语暂时无法加载" skeleton={<SkeletonRows count={2} />}>
        {(payload) => {
          const items = payload.items ?? [];
          const shown = items.filter((item) => filter === '全部' || item.status === filter);
          const pending = items.filter((item) => item.status === '待审核').length;
          return (
            <div className="crane-review__body">
              {payload.ready ? null : <Notice tone="warning">千纸鹤寄语数据表尚未配置，暂时无法审核寄语。</Notice>}
              <div className="crane-review__bar">
                <Segmented items={CRANE_FILTERS} value={filter} onChange={setFilter} ariaLabel="寄语审核状态" />
                <span className="flex-1" />
                <span className="t-caption t-muted crane-review__summary" role="status" aria-live="polite" aria-atomic>
                  {`${pending} 条待审核 · 共 ${items.length} 条寄语 · 当前显示 ${shown.length} 条`}
                </span>
              </div>
              {shown.length ? (
                <div className="crane-review">
                  {shown.map((item) => (
                    <CraneCard
                      key={item.id}
                      item={item}
                      busy={busyId === item.id}
                      disabled={!ready || (busyId !== null && busyId !== item.id)}
                      onReview={(row, status) => void review(row, status)}
                    />
                  ))}
                </div>
              ) : (
                <div className="crane-review__empty">
                  <EmptyState
                    icon={SendIcon}
                    title={filter === '全部' ? '还没有寄语提交' : `暂无${filter}寄语`}
                    description="会员在首页「写下寄语」提交后会进入待审核，审核通过后展示在首页纸鹤上。"
                  />
                </div>
              )}
            </div>
          );
        }}
      </SupportRegion>
    </section>
  );
}

export function MessagesView() {
  useSupportPaint();
  const { notify } = useFlash();
  const [filter, setFilter] = useState('已发布');
  const [editing, setEditing] = useState<MessageItem | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const region = useAsyncRegion<MessagesPayload>({ load: readMessages });
  const { reload } = region;
  const ready = region.data?.ready ?? false;

  const openCreate = useCallback(() => {
    setEditing(null);
    setDrawerOpen(true);
  }, []);

  const openEdit = useCallback((item: MessageItem) => {
    setEditing(item);
    setDrawerOpen(true);
  }, []);

  const handleSaved = useCallback(() => {
    setDrawerOpen(false);
    setFilter('草稿');
    void reload();
  }, [reload]);

  const toggleStatus = useCallback(
    async (item: MessageItem) => {
      const status: MessageStatus = item.status === '已发布' ? '已下架' : '已发布';
      const publishing = status === '已发布';
      const confirmed = await confirmAction({
        title: `${publishing ? '发布' : '下架'}这条留言？`,
        description: publishing ? '发布后显示在管理端留言墙。' : '下架后移出已发布视图，内容仍会保留。',
        confirmLabel: publishing ? '发布' : '下架',
      });
      if (!confirmed) return;
      try {
        await setMessageStatus(item, status);
        notify({ tone: 'success', title: publishing ? '留言已发布' : '留言已下架' });
        await reload();
      } catch (error) {
        notify(supportFailure(error, '状态未更新'));
      }
    },
    [notify, reload],
  );

  return (
    <div className="wspad console-messages">
      <PageHead
        title="红会留言墙"
        description="留住值得记住的话，让每一段寄语有署名、有出处。"
        actions={
          <Button variant="primary" icon={PlusIcon} disabled={!ready} onClick={openCreate}>
            新增留言
          </Button>
        }
      />
      <SupportRegion region={region} errorTitle="留言墙暂时无法加载" skeleton={<SkeletonRows count={3} />}>
        {(payload) => {
          const items = payload.items ?? [];
          const shown = items.filter((item) => filter === '全部' || item.status === filter);
          const published = items.filter((item) => item.status === '已发布').length;
          return (
            <div className="console-messages__body">
              {payload.ready ? null : <Notice tone="warning">留言墙数据表尚未配置，暂时无法保存内容。</Notice>}
              <div className="message-wall__bar">
                <Segmented items={FILTERS} value={filter} onChange={setFilter} ariaLabel="留言状态" />
                <span className="flex-1" />
                <span className="t-caption t-muted message-wall__summary" role="status" aria-live="polite" aria-atomic>
                  {`${published} 条已发布 · 共 ${items.length} 条留言 · 当前显示 ${shown.length} 条`}
                </span>
                <Button variant="secondary" icon={RefreshIcon} onClick={() => void reload()}>
                  刷新
                </Button>
              </div>
              {shown.length ? (
                <div className="message-wall">
                  {shown.map((item) => (
                    <MessageCard key={item.id} item={item} onEdit={openEdit} onToggle={(row) => void toggleStatus(row)} />
                  ))}
                </div>
              ) : (
                <div className="message-wall__empty">
                  <EmptyState
                    icon={QuoteIcon}
                    title={filter === '全部' ? '还没有留言' : `暂无${filter}留言`}
                    description="整理真实的红会故事与寄语，注明署名和来源后发布到留言墙。"
                  />
                </div>
              )}
            </div>
          );
        }}
      </SupportRegion>
      <CraneReviewSection />
      <MessageDrawer open={drawerOpen} item={editing} onOpenChange={setDrawerOpen} onSaved={handleSaved} />
    </div>
  );
}