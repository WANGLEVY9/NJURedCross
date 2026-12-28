'use client';

/**
 * 温暖连接 tab. The birthday branch (me-birthday.js:283-332) stacks the morning
 * card entry, the invitation inbox, the favourites list, both blessing panels
 * and the enrollment panel; the legacy branch (me-legacy.js:236-243) only has
 * the read-only enrollments and the favourites list.
 */
import { useState } from 'react';
import { fullDateTime } from '@njuredcross/shared/format';
import type { ErrorLike } from '@/lib/api';
import { Button, ButtonLink } from '@/components/ui/button';
import { ErrorState } from '@/components/ui/error-state';
import { Panel } from '@/components/ui/panel';
import { ReceivedBlessingsPanel, WrittenBlessingsPanel } from '@/components/portal/blessing-panels';
import { blessingErrorFeedback, type BlessingFeedbackSink } from '@/components/portal/blessing-letter';
import { MorningSignupDrawer } from '../../morning/_components/morning-signup-drawer';
import { MorningFeedbackDrawer } from '../../morning/_components/morning-feedback-drawer';
import { getMorningInvitationFeedback, type MorningFeedbackInvitation } from '../../morning/_lib/morning-api';
import { RecordPanel, RecordRow } from './me-bits';
import { EnrollmentsPanel, FavoritesPanel } from './records';
import type { EnrollmentRow, InvitationRow, WarmthExtras } from './me-data';

const DIRECTIONS = ['sent', 'received'] as const;

function Invitations({
  invitations,
  error,
  push,
  reload,
}: {
  invitations: { sent?: InvitationRow[]; received?: InvitationRow[] };
  error: ErrorLike | null;
  push: BlessingFeedbackSink;
  reload: () => Promise<void>;
}) {
  const [token, setToken] = useState('');
  const [invitation, setInvitation] = useState<MorningFeedbackInvitation | null>(null);
  const [open, setOpen] = useState(false);

  const openFeedback = async (actionToken: string) => {
    try {
      const response = await getMorningInvitationFeedback(actionToken);
      setToken(actionToken);
      setInvitation(response.invitation);
      setOpen(true);
    } catch (failure) {
      const feedback = blessingErrorFeedback(failure, '邀约暂时无法打开');
      if (feedback) push(feedback);
    }
  };

  return (
    <section id="member-warmth-invitations" className="stack-4 member-anchor">
      <h2 className="t-h2">我的好友邀约</h2>
      {error ? (
        <ErrorState title="邀约记录暂时无法加载" error={error} onRetry={() => void reload()} />
      ) : (
        <div className="stack-4">
          {DIRECTIONS.map((direction) => {
            const rows = (direction === 'sent' ? invitations.sent : invitations.received) ?? [];
            return (
              <RecordPanel
                key={direction}
                title={direction === 'sent' ? '我发出的邀约' : '我收到的邀约'}
                description={
                  direction === 'sent' ? '查看等待回应、已同意及其他邀约结果。' : '处理新的邀约，同意后可随时查看对方邮箱。'
                }
                rows={rows.map((item) => (
                  <RecordRow
                    key={item.id}
                    type={direction === 'sent' ? '发起邀约' : '收到邀约'}
                    title={item.otherNickname || '一位同学'}
                    status={
                      item.status === '已反馈'
                        ? '已同意'
                        : item.status === '已发送'
                          ? direction === 'sent' ? '等待回应' : '待处理'
                          : item.status
                    }
                    detail={[
                      item.id,
                      fullDateTime(item.createdAt),
                      item.message,
                      direction === 'received' && item.status === '已反馈' && item.inviterEmail
                        ? `对方邮箱：${item.inviterEmail}`
                        : '',
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                    action={
                      direction === 'received' && item.status === '已发送' && item.actionToken ? (
                        <Button variant="primary" size="sm" onClick={() => void openFeedback(item.actionToken ?? '')}>
                          处理邀约
                        </Button>
                      ) : null
                    }
                  />
                ))}
                emptyTitle={direction === 'sent' ? '还没有发出的邀约' : '暂时没有收到邀约'}
                emptyDescription="在同行广场认识与你同频的伙伴。"
              />
            );
          })}
        </div>
      )}
      <MorningFeedbackDrawer
        open={open}
        token={token}
        invitation={invitation}
        onOpenChange={setOpen}
        onDecided={() => void reload()}
      />
    </section>
  );
}

export interface WarmthSlotProps {
  birthday: boolean;
  extras: WarmthExtras | undefined;
  enrollments: EnrollmentRow[];
  push: BlessingFeedbackSink;
  reload: () => Promise<void>;
  scrollToSection: (id: string) => void;
  route: string;
}

export function WarmthSlot({ birthday, extras, enrollments, push, reload, scrollToSection, route }: WarmthSlotProps) {
  const [signupOpen, setSignupOpen] = useState(false);
  const favorites = extras?.favorites ?? [];

  if (!birthday) {
    return (
      <div className="member-warmth-cols">
        <div className="stack-5 member-warmth__main">
          <EnrollmentsPanel rows={enrollments} legacy push={push} reload={reload} scrollToSection={scrollToSection} />
        </div>
        <div className="stack-5 member-warmth__side">
          <FavoritesPanel rows={favorites} push={push} reload={reload} />
        </div>
      </div>
    );
  }

  /* Desktop: the correspondence column (card entry, invitations, enrollments)
     beside the keepsake column (wishlist + both blessing ledgers); me.css
     .member-warmth-cols stacks them below 1240px. Every section stays mounted. */
  return (
    <div className="member-warmth-cols">
      <div className="stack-5 member-warmth__main">
        <Panel className="morning-member-entry">
          <div className="stack-4">
            <div>
              <h3 className="t-h3">早安晚安 · 我的同行名片</h3>
              <p className="t-caption">编辑资料后提交管理员审核；审核通过前广场继续展示原名片。</p>
            </div>
            <div className="row-3 row-wrap">
              <Button variant="secondary" onClick={() => setSignupOpen(true)}>编辑同行名片</Button>
              <ButtonLink variant="ghost" href="/morning/plaza">浏览同行广场</ButtonLink>
            </div>
          </div>
        </Panel>
        <MorningSignupDrawer
          open={signupOpen}
          startEdit
          onOpenChange={setSignupOpen}
          onDone={() => void reload()}
        />
        <Invitations
          invitations={extras?.invitations ?? {}}
          error={extras?.invitationsError ?? null}
          push={push}
          reload={reload}
        />
        <EnrollmentsPanel rows={enrollments} push={push} reload={reload} scrollToSection={scrollToSection} />
      </div>
      <div className="stack-5 member-warmth__side">
        <FavoritesPanel rows={favorites} id="morning-favorites" push={push} reload={reload} scrollToSection={scrollToSection} />
        <WrittenBlessingsPanel
          blessings={extras?.blessings ?? []}
          joined={enrollments.some((item) => item.program === 'birthday' && item.status === '已确认')}
          onChanged={() => void reload()}
          feedback={push}
          route={route}
        />
        <ReceivedBlessingsPanel
          delivered={extras?.delivered ?? []}
          onChanged={() => void reload()}
          feedback={push}
          route={route}
        />
      </div>
    </div>
  );
}