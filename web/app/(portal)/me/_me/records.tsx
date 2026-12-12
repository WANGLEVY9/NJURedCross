'use client';

/**
 * 参与记录 / 温暖连接 record panels — ports of me-birthday.js:205-332 and
 * me-legacy.js:153-232. The two branches share the registration, submission,
 * materials and favourites panels; the enrollment panel differs (birthday adds
 * 修改 / 退出 and collapses the status to three public states).
 */
import { useState } from 'react';
import { birthdayLabel } from '@njuredcross/shared/warmth-options';
import { fullDateTime } from '@njuredcross/shared/format';
import { shellIcon } from '@/components/shell/icons';
import { Button, ButtonLink } from '@/components/ui/button';
import { Notice } from '@/components/ui/notice';
import { Panel } from '@/components/ui/panel';
import { confirmAction } from '@/components/ui/overlay';
import { blessingErrorFeedback, type BlessingFeedbackSink } from '@/components/portal/blessing-letter';
import { removeMorningFavorite, type PlazaCardView } from '../../morning/_lib/morning-api';
import { InterestDrawer } from './interest-drawer';
import { PROGRAM_LABELS, RecordPanel, RecordRow, displayEnrollmentStatus } from './me-bits';
import { withdrawWarmthInterest, type EnrollmentRow, type RegistrationRow, type SubmissionRow } from './me-data';

const CalendarIcon = shellIcon('calendar');
const MegaphoneIcon = shellIcon('megaphone');
const HeartIcon = shellIcon('heart');

export function RegistrationsPanel({ rows }: { rows: RegistrationRow[] }) {
  return (
    <RecordPanel
      title="我的活动报名"
      description="报名、候补与现场签到的当前状态。"
      rows={rows.map((item, index) => (
        <RecordRow
          key={item.code || index}
          type="活动报名"
          title={item.eventName}
          status={item.cancelledAt ? '已取消' : item.checkedInAt ? '已签到' : item.status}
          detail={[item.code, fullDateTime(item.startAt), item.location].filter(Boolean).join(' · ')}
          href={item.eventId ? `/events/${encodeURIComponent(item.eventId)}` : '/events'}
        />
      ))}
      emptyTitle="还没有报名记录"
      emptyDescription="浏览正在开放的活动，选择场次后即可报名。"
      emptyAction={
        <ButtonLink variant="primary" size="sm" icon={CalendarIcon} href="/events">浏览活动</ButtonLink>
      }
    />
  );
}

export function SubmissionsPanel({ rows }: { rows: SubmissionRow[] }) {
  return (
    <RecordPanel
      title="我的内容投稿"
      description="投稿进入人工审核队列后的结论。"
      rows={rows.map((item, index) => (
        <RecordRow
          key={item.id || index}
          type={item.category || '内容投稿'}
          title={item.title}
          status={item.status}
          detail={[item.id, fullDateTime(item.submittedAt), item.reviewNote ? `审核意见：${item.reviewNote}` : '']
            .filter(Boolean)
            .join(' · ')}
        />
      ))}
      emptyTitle="还没有投稿记录"
      emptyDescription="稿件、摄影与设计作品都可以投递，全部经人工审核。"
      emptyAction={
        <ButtonLink variant="primary" size="sm" icon={MegaphoneIcon} href="/submit">去投稿</ButtonLink>
      }
    />
  );
}

export function MaterialsNotice() {
  return (
    <Panel>
      <Notice tone="info" title="物资借用记录">物资借用记录请按申请编号查询。</Notice>
    </Panel>
  );
}

export interface EnrollmentsPanelProps {
  rows: EnrollmentRow[];
  /** Legacy: raw status, no actions, and a different empty description. */
  legacy?: boolean;
  push: BlessingFeedbackSink;
  reload: () => Promise<void>;
  scrollToSection: (id: string) => void;
}

export function EnrollmentsPanel({ rows, legacy = false, push, reload, scrollToSection }: EnrollmentsPanelProps) {
  const [editing, setEditing] = useState<EnrollmentRow | null>(null);

  const withdraw = async (item: EnrollmentRow) => {
    const label = PROGRAM_LABELS[item.program ?? ''] || item.program || '';
    const confirmed = await confirmAction({
      title: `退出「${label}」？`,
      description: '退出后不再进入匹配或发送队列；如需重新参加，可以再次提交登记。',
      confirmLabel: '确认退出',
      tone: 'danger',
    });
    if (!confirmed) return;
    try {
      await withdrawWarmthInterest(item.id);
      push({ tone: 'success', title: '已退出', message: '之后不会再进入匹配或发送队列。' });
      await reload();
    } catch (error) {
      const feedback = blessingErrorFeedback(error, '退出失败');
      if (feedback) push(feedback);
    }
  };

  return (
    <>
      <RecordPanel
        id={legacy ? undefined : 'member-warmth-enrollments'}
        className={legacy ? undefined : 'member-anchor'}
        title="我的温暖连接登记"
        description="参加意愿、接收频率与处理进度。"
        rows={rows.map((item) => {
          const program = item.program ?? '';
          const title = legacy
            ? item.frequency === 'weekly' ? '每周接收' : '仅接收一次'
            : program === 'birthday'
              ? `生日祝福${item.campus ? ` · ${item.campus}` : ''}`
              : item.frequency === 'weekly' ? '每周接收' : '仅接收一次';
          const detail = [
            item.id,
            !legacy && program === 'birthday' && item.birthdayMonthDay ? `生日 ${birthdayLabel(item)}` : '',
            fullDateTime(item.submittedAt),
          ]
            .filter(Boolean)
            .join(' · ');
          return (
            <RecordRow
              key={item.id}
              type={PROGRAM_LABELS[program] || program}
              title={title}
              status={legacy ? item.status : displayEnrollmentStatus(item.status)}
              detail={detail}
              legacy={legacy}
              action={
                !legacy && item.status !== '已退出' ? (
                  <div className="row-2 row-wrap">
                    {program === 'birthday' ? (
                      <Button variant="secondary" size="sm" onClick={() => setEditing(item)}>修改</Button>
                    ) : null}
                    <Button variant="danger" size="sm" onClick={() => withdraw(item)}>退出</Button>
                  </div>
                ) : null
              }
            />
          );
        })}
        emptyTitle="还没有登记温暖连接"
        emptyDescription={
          legacy
            ? '生日祝福与早安晚安同行计划完全自愿，随时可以退出。'
            : '生日祝福计划完全自愿，随时可以退出；早安晚安通过同行名片入口单独管理。'
        }
        emptyAction={
          legacy ? undefined : (
            <ButtonLink variant="primary" size="sm" icon={HeartIcon} href="/community">了解计划</ButtonLink>
          )
        }
      />
      {legacy ? null : (
        <InterestDrawer
          item={editing}
          open={Boolean(editing)}
          onOpenChange={(open) => {
            if (!open) setEditing(null);
          }}
          push={push}
          onDone={async () => {
            await reload();
            scrollToSection('member-warmth-enrollments');
          }}
        />
      )}
    </>
  );
}

export interface FavoritesPanelProps {
  rows: PlazaCardView[];
  /** Birthday only: the anchor id and the post-remove scroll target. */
  id?: string;
  push: BlessingFeedbackSink;
  reload: () => Promise<void>;
  scrollToSection?: (id: string) => void;
}

export function FavoritesPanel({ rows, id, push, reload, scrollToSection }: FavoritesPanelProps) {
  const remove = async (cardId: string) => {
    try {
      await removeMorningFavorite(cardId);
      push({ tone: 'success', title: '已移出心愿单', message: '' });
      await reload();
      if (id) scrollToSection?.(id);
    } catch (error) {
      const feedback = blessingErrorFeedback(error, '移除收藏失败');
      if (feedback) push(feedback);
    }
  };

  return (
    <RecordPanel
      id={id}
      title="我的名片心愿单"
      description="收藏的同行名片会保存在这里，方便随时查看。"
      rows={rows.map((item) => {
        const href = `/morning/plaza/${encodeURIComponent(item.id)}`;
        return (
          <RecordRow
            key={item.id}
            type="早安晚安"
            title={item.nickname || '同行名片'}
            status={item.campus || '已收藏'}
            detail={[item.gender, ...(item.interestTags ?? [])].filter(Boolean).join(' · ')}
            href={href}
            action={
              <div className="row-2 row-wrap">
                <ButtonLink variant="ghost" size="sm" href={href}>查看</ButtonLink>
                <Button variant="ghost" size="sm" onClick={() => remove(item.id)}>移出收藏</Button>
              </div>
            }
          />
        );
      })}
      emptyTitle="心愿单还是空的"
      emptyDescription="在同行名片详情中点击“加入收藏夹”，喜欢的伙伴就会出现在这里。"
      emptyAction={
        <ButtonLink variant="primary" size="sm" icon={HeartIcon} href="/morning/plaza">浏览同行广场</ButtonLink>
      }
    />
  );
}