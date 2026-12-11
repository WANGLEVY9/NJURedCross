'use client';

/**
 * Shared blessing panels — port of public/app/portal/warmth-panels.js.
 *
 * 「我写的生日祝福」and「我收到的生日祝福」are rendered by /community and /me from
 * this one module, so the row copy, the action set per status and the report
 * progress can never drift between the two surfaces.
 *
 * Two deliberate departures from native:
 *   - the pure-preview Modal becomes a Drawer (Modal is reserved for irreversible
 *     confirmations, NOTES §3), matching blessing-letter's own mapping;
 *   - refresh reconciles keyed rows instead of replacing the whole panel
 *     (warmth-panels.js:270), so focus and scroll survive a refresh.
 */
import { useState, type ReactNode, type RefObject } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import type { IndicatorTone } from '@njuredcross/shared';
import { birthdayLabel } from '@njuredcross/shared/warmth-options';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Panel } from '@/components/ui/panel';
import { Queue, QueueRow, type QueuePriority } from '@/components/ui/queue';
import { StatusIndicator } from '@/components/ui/status-indicator';
import { shellIcon } from '@/components/shell/icons';
import { isMigrated, leaveTo } from '@/lib/navigation';
import { prefersReducedMotion } from '@/lib/motion';
import { timeBrowserPhase } from '@/lib/telemetry';
import { deleteWrittenBlessing } from './blessing-actions';
import { BlessingDrawer } from './blessing-drawer';
import {
  BlessingLetterDrawer,
  BlessingReportDrawer,
  fullDateTime,
  type BlessingFeedbackSink,
  type BlessingRow,
  type DeliveredBlessing,
  type WrittenBlessing,
} from './blessing-letter';

const InboxIcon = shellIcon('inbox');
const SparkleIcon = shellIcon('sparkle');
const HeartIcon = shellIcon('heart');
const ChevronDownIcon = shellIcon('chevronDown');

const DELIVERED_SOURCE_LABELS: Record<string, string> = {
  指定: '有同学指定送给你',
  一对一匹配: '随机匹配送给你',
  仓库抽取: '来自祝福仓库',
};

/** 未审核与「需修改」可编辑；已通过只可删除；已拒绝只可重写。 */
const EDITABLE_BLESSING_STATUSES = ['待审核', '需修改'];

/**
 * warmth-panels.js:19-29, not the shared statusTone: this vocabulary treats
 * 已送达 as success and reads the composite 已举报 · … labels, neither of which
 * the generic formatter recognises. 需修改 is also error here, warning there.
 */
function toneFor(status?: string): IndicatorTone {
  const value = String(status || '');
  if (value.includes('已举报')) {
    if (value.includes('已处理') || value.includes('已受理')) return 'success';
    if (value.includes('已驳回')) return 'neutral';
    return 'warning';
  }
  if (['已确认', '已通过', '已签到', '已送达'].includes(value)) return 'success';
  if (['已取消', '需修改', '已退出', '已拒绝'].includes(value)) return 'error';
  return 'warning';
}

function priorityFor(status?: string): QueuePriority {
  const tone = toneFor(status);
  return tone === 'success' ? 'low' : tone === 'error' ? 'high' : 'medium';
}

/** 收到的祝福：把举报状态放在状态位上，举报人一眼看到进展。 */
function deliveredStatus(item: DeliveredBlessing): string {
  if (!item.reported) return '已送达';
  if (item.reportStatus === '已处理') return '已举报 · 已受理';
  if (item.reportStatus === '已驳回') return '已举报 · 已驳回';
  return '已举报 · 处理中';
}

function BlessingPanel({
  id,
  title,
  description,
  count,
  open,
  onOpenChange,
  toggleRef,
  children,
}: {
  id: string;
  title: string;
  description: string;
  count: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  toggleRef?: RefObject<HTMLButtonElement | null>;
  children: ReactNode;
}) {
  return (
    <Panel
      id={id}
      className="warmth-member-blessings"
      title={title}
      description={description}
      actions={
        <>
          <Badge tone={count ? 'accent' : 'neutral'}>{`${count} 条`}</Badge>
          <Button
            ref={toggleRef}
            variant="ghost"
            size="sm"
            icon={ChevronDownIcon}
            aria-expanded={open}
            aria-controls={`${id}-body`}
            onClick={() => onOpenChange(!open)}
          >
            {open ? '收起' : '展开'}
          </Button>
        </>
      }
    >
      <div id={`${id}-body`} hidden={!open}>
        {children}
      </div>
    </Panel>
  );
}

/* --------------------------------------------------------------------------
   我写的生日祝福
   -------------------------------------------------------------------------- */

export interface WrittenBlessingsPanelProps {
  blessings?: WrittenBlessing[];
  id?: string;
  defaultOpen?: boolean;
  /** Controlled expansion, so the report banner can open this panel. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  onChanged?: (() => void) | null;
  joined?: boolean;
  feedback?: BlessingFeedbackSink | null;
  route?: string;
  toggleRef?: RefObject<HTMLButtonElement | null>;
}

export function WrittenBlessingsPanel({
  blessings = [],
  id = 'member-warmth-blessings',
  defaultOpen = false,
  open,
  onOpenChange,
  onChanged = null,
  joined = true,
  feedback = null,
  route,
  toggleRef,
}: WrittenBlessingsPanelProps) {
  const pathname = usePathname();
  const router = useRouter();
  const telemetryRoute = route ?? pathname;
  const [expanded, setExpanded] = useState(defaultOpen);
  const isOpen = open ?? expanded;
  const setOpen = (next: boolean) => {
    setExpanded(next);
    onOpenChange?.(next);
  };

  // One overlay slot: preview, edit and rewrite are mutually exclusive, and the
  // item is kept while closing so the letter does not blank out mid-animation.
  const [overlay, setOverlay] = useState<{ mode: 'preview' | 'edit' | 'create'; item: WrittenBlessing | null }>({
    mode: 'preview',
    item: null,
  });
  const [overlayOpen, setOverlayOpen] = useState(false);
  const show = (mode: 'preview' | 'edit' | 'create', item: WrittenBlessing | null) => {
    setOverlay({ mode, item });
    setOverlayOpen(true);
  };

  /** 未加入计划时去内建广场的加入入口；已在广场则滚动到该入口。 */
  const goToJoinEntry = () => {
    if (pathname === '/warmth' || pathname === '/community') {
      document.getElementById('warmth-write-entry')?.scrollIntoView({
        behavior: prefersReducedMotion() ? 'auto' : 'smooth',
        block: 'start',
      });
      return;
    }
    const href = '/warmth';
    void timeBrowserPhase(telemetryRoute, 'navigation', () => {
      if (isMigrated(href)) router.push(href);
      else leaveTo(href);
    });
  };

  const preview = overlay.item;
  const previewRows: BlessingRow[] = preview
    ? [
        ['状态', preview.status || '—'],
        ['投递方式', preview.delivery || '—'],
        ...(preview.deliveryKey === 'friend'
          ? ([
              ['挚友昵称', preview.friendNickname || '—'],
              [
                '挚友生日',
                birthdayLabel({
                  birthdayCalendar: preview.friendBirthdayCalendar,
                  birthdayMonthDay: preview.friendBirthday,
                }),
              ],
              ['挚友邮箱', preview.friendEmail || '—'],
              ['计划投递日期', preview.scheduledDate || '—'],
              ['邮件投递', preview.friendDeliveryStatus || '等待审核'],
            ] as BlessingRow[])
          : []),
        ['提交时间', fullDateTime(preview.submittedAt)],
        preview.reviewNote
          ? ['审核意见', preview.reviewNote]
          : preview.previousReviewNote
            ? ['上一次审核意见', preview.previousReviewNote]
            : null,
      ].filter((row): row is BlessingRow => row !== null)
    : [];

  return (
    <>
      <BlessingPanel
        id={id}
        title="我写的生日祝福"
        description="每条都可就地操作：查看详情、编辑（含删除）或重写。"
        count={blessings.length}
        open={isOpen}
        onOpenChange={setOpen}
        toggleRef={toggleRef}
      >
        {blessings.length ? (
          <Queue>
            {blessings.map((item) => {
              const editable = EDITABLE_BLESSING_STATUSES.includes(item.status || '');
              const rejected = item.status === '已拒绝';
              const detail = [
                `内容：${item.content || item.excerpt || ''}`,
                item.id,
                fullDateTime(item.submittedAt),
                item.delivery,
                item.deliveryKey === 'friend'
                  ? `${item.friendBirthday || ''} · ${item.friendDeliveryStatus || '等待审核'}`
                  : '',
                item.reviewNote
                  ? `审核意见：${item.reviewNote}`
                  : item.previousReviewNote
                    ? `上一次审核意见：${item.previousReviewNote}`
                    : '',
                editable
                  ? '可直接「编辑」，或「查看」详情'
                  : rejected
                    ? '审核不通过，可点「重写」再写一条'
                    : '点「查看」详情',
              ]
                .filter(Boolean)
                .join(' · ');
              return (
                <QueueRow
                  key={item.id}
                  type="生日祝福"
                  title={item.excerpt || item.content?.slice(0, 60) || '生日祝福投稿'}
                  detail={detail}
                  priority={priorityFor(item.status)}
                  meta={<StatusIndicator label={item.status || '未知'} tone={toneFor(item.status)} />}
                  action={
                    <>
                      <Button variant="ghost" size="sm" onClick={() => show('preview', item)}>
                        查看
                      </Button>
                      {editable ? (
                        <Button variant="primary" size="sm" onClick={() => show('edit', item)}>
                          编辑
                        </Button>
                      ) : null}
                      {!editable && !rejected ? (
                        <Button
                          variant="danger"
                          size="sm"
                          onClick={() => void deleteWrittenBlessing(item, { onChanged, feedback })}
                        >
                          删除
                        </Button>
                      ) : null}
                      {rejected ? (
                        <Button variant="primary" size="sm" icon={SparkleIcon} onClick={() => show('create', null)}>
                          重写
                        </Button>
                      ) : null}
                    </>
                  }
                />
              );
            })}
          </Queue>
        ) : (
          <EmptyState
            icon={InboxIcon}
            title="还没有生日祝福投稿"
            description="加入生日祝福计划后就可以给同学写祝福，审核通过后也会收到一对一的祝福。"
            actions={
              joined ? (
                <Button variant="primary" size="sm" icon={SparkleIcon} onClick={() => show('create', null)}>
                  去写祝福
                </Button>
              ) : (
                <Button variant="primary" size="sm" icon={HeartIcon} onClick={goToJoinEntry}>
                  加入生日祝福
                </Button>
              )
            }
          />
        )}
      </BlessingPanel>

      {/* 「查看」为纯预览：不提供编辑 / 删除，操作统一放在行内按钮与编辑抽屉里。 */}
      <BlessingLetterDrawer
        open={overlayOpen && overlay.mode === 'preview'}
        onOpenChange={setOverlayOpen}
        title="生日祝福预览"
        content={preview?.content || preview?.excerpt || ''}
        nickname={preview?.nickname}
        campus={preview?.campus || preview?.senderCampus}
        submittedAt={preview?.submittedAt}
        seal={preview?.status}
        rows={previewRows}
      />
      <BlessingDrawer
        open={overlayOpen && overlay.mode !== 'preview'}
        onOpenChange={setOverlayOpen}
        blessing={overlay.mode === 'edit' ? overlay.item : null}
        onDone={onChanged}
        feedback={feedback}
        route={telemetryRoute}
      />
    </>
  );
}

/* --------------------------------------------------------------------------
   我收到的生日祝福
   -------------------------------------------------------------------------- */

export interface ReceivedBlessingDetailProps {
  item: DeliveredBlessing | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onChanged?: (() => void) | null;
  feedback?: BlessingFeedbackSink | null;
  route?: string;
}

/** warmth-panels.js:168-186 — also opened by the community report banner. */
export function ReceivedBlessingDetail({
  item,
  open,
  onOpenChange,
  onChanged = null,
  feedback = null,
  route,
}: ReceivedBlessingDetailProps) {
  const [reportOpen, setReportOpen] = useState(false);
  return (
    <>
      <BlessingLetterDrawer
        open={open}
        onOpenChange={onOpenChange}
        title="收到的生日祝福"
        content={item?.content}
        nickname={item?.nickname}
        campus={item?.senderCampus}
        origin={item?.writtenLabel}
        seal="已送达"
        rows={[
          ['来源', DELIVERED_SOURCE_LABELS[item?.source || ''] || '—'],
          ['送达时间', fullDateTime(item?.deliveredAt)],
        ]}
        reportable
        reported={item?.reported}
        reportStatus={item?.reportStatus}
        reportResolution={item?.reportResolution}
        onReport={() => setReportOpen(true)}
      />
      <BlessingReportDrawer
        open={reportOpen}
        onOpenChange={setReportOpen}
        submissionId={item?.submissionId || ''}
        onDone={onChanged ?? undefined}
        feedback={feedback}
        route={route}
      />
    </>
  );
}

export interface ReceivedBlessingsPanelProps {
  delivered?: DeliveredBlessing[];
  id?: string;
  defaultOpen?: boolean;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  onChanged?: (() => void) | null;
  feedback?: BlessingFeedbackSink | null;
  route?: string;
  toggleRef?: RefObject<HTMLButtonElement | null>;
}

export function ReceivedBlessingsPanel({
  delivered = [],
  id = 'member-warmth-delivered',
  defaultOpen = false,
  open,
  onOpenChange,
  onChanged = null,
  feedback = null,
  route,
  toggleRef,
}: ReceivedBlessingsPanelProps) {
  const [expanded, setExpanded] = useState(defaultOpen);
  const isOpen = open ?? expanded;
  const setOpen = (next: boolean) => {
    setExpanded(next);
    onOpenChange?.(next);
  };
  const [detail, setDetail] = useState<DeliveredBlessing | null>(null);
  const [detailOpen, setDetailOpen] = useState(false);

  // 管理员受理举报并撤下的祝福，从收件列表消失（举报进展在顶部横幅里保留）
  const visible = delivered.filter((item) => !item.withdrawn);

  return (
    <>
      <BlessingPanel
        id={id}
        title="我收到的生日祝福"
        description="生日当天由平台送达；举报后这里会显示处理进展。"
        count={visible.length}
        open={isOpen}
        onOpenChange={setOpen}
        toggleRef={toggleRef}
      >
        {visible.length ? (
          <Queue>
            {visible.map((item) => {
              const status = deliveredStatus(item);
              const detailText = [
                item.nickname ? `来自：${item.nickname}` : '',
                item.senderCampus ? `写信人校区：${item.senderCampus}` : '',
                DELIVERED_SOURCE_LABELS[item.source || ''] || '',
                item.deliveredAt ? fullDateTime(item.deliveredAt) : '',
                item.reported ? '查看举报进展' : '点击查看详情',
              ]
                .filter(Boolean)
                .join(' · ');
              return (
                <QueueRow
                  key={item.id}
                  type="收到的祝福"
                  title={item.content}
                  detail={detailText}
                  priority={priorityFor(status)}
                  meta={<StatusIndicator label={status} tone={toneFor(status)} />}
                  ariaLabel={`查看来自 ${item.nickname || '一位同学'} 的生日祝福`}
                  onClick={() => {
                    setDetail(item);
                    setDetailOpen(true);
                  }}
                />
              );
            })}
          </Queue>
        ) : (
          <EmptyState
            icon={InboxIcon}
            title="还没有收到生日祝福"
            description="生日当天，写给你的祝福会送达到这里，可以随时点开慢慢读。"
          />
        )}
      </BlessingPanel>

      <ReceivedBlessingDetail
        item={detail}
        open={detailOpen}
        onOpenChange={setDetailOpen}
        onChanged={onChanged}
        feedback={feedback}
        route={route}
      />
    </>
  );
}