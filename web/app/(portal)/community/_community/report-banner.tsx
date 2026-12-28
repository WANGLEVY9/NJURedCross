'use client';

/**
 * 我的举报受理状态 — warmth-birthday.js:359-406.
 *
 * §12 Q10 is the deliberate improvement over native: a failed read of the
 * delivered list must never silently remove this banner. With rows on screen the
 * banner stays and a retry is appended below them; with nothing on screen a
 * visible error face takes its place. `deliveredError` is tracked separately from
 * `lettersError` so a failure of the *written* list alone cannot trigger it.
 *
 * The section is written out rather than using <Panel> because `data-tone` must
 * sit on the same element as the id (Panel does not forward data attributes).
 * The classes match Panel's own surface so the two stay visually identical.
 */
import { useState } from 'react';
import { ReceivedBlessingDetail } from '@/components/portal/blessing-panels';
import { blessingErrorFeedback, redirectIfAuthError, type BlessingFeedbackSink, type DeliveredBlessing } from '@/components/portal/blessing-letter';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Notice } from '@/components/ui/notice';
import { StatusIndicator } from '@/components/ui/status-indicator';
import { shellIcon } from '@/components/shell/icons';
import type { IndicatorTone } from '@njuredcross/shared';
import {
  REPORT_ACKNOWLEDGE,
  REPORT_ACK_DONE_BODY,
  REPORT_ACK_DONE_TITLE,
  REPORT_ERROR_BODY,
  REPORT_ERROR_TITLE,
  REPORT_TITLE,
  REPORT_VIEW_RECEIVED,
  reportAckLabel,
  reportConcluded,
  reportDetailLabel,
  reportStatusLabel,
} from './community-copy';
import { acknowledgeReport, pendingReports } from './community-data';

const CheckIcon = shellIcon('check');
const ArrowRightIcon = shellIcon('arrowRight');
const RefreshIcon = shellIcon('refresh');

const reportStatusTone = (status?: string): IndicatorTone =>
  status === '已处理' ? 'success' : status === '已驳回' ? 'neutral' : 'warning';

export interface ReportBannerProps {
  delivered: readonly DeliveredBlessing[];
  deliveredError: boolean;
  authenticated: boolean;
  route: string;
  refresh: () => void;
  feedback: BlessingFeedbackSink;
  onOpenReceived: () => void;
}

export function ReportBanner({ delivered, deliveredError, authenticated, route, refresh, feedback, onOpenReceived }: ReportBannerProps) {
  const [detail, setDetail] = useState<DeliveredBlessing | null>(null);
  if (!authenticated) return null;

  const reported = pendingReports(delivered);

  if (!reported.length) {
    if (!deliveredError) return null;
    return (
      <section
        id="community-report-banner"
        data-tone="warning"
        data-slot="panel"
        className="warmth-report-banner rounded-xl border border-line bg-surface-raised shadow-e1"
      >
        <div className="stack-3 p-5">
          <StatusIndicator label={REPORT_ERROR_TITLE} tone="warning" />
          <p className="t-secondary">{REPORT_ERROR_BODY}</p>
          <div className="row-3 row-wrap">
            <Button variant="secondary" size="sm" icon={RefreshIcon} onClick={refresh}>
              重新加载
            </Button>
          </div>
        </div>
      </section>
    );
  }

  const accepted = reported.filter((item) => item.reportStatus === '已处理').length;
  const pending = reported.filter((item) => !item.reportStatus || item.reportStatus === '待处理').length;
  const overallTone: IndicatorTone = accepted ? 'success' : pending ? 'warning' : 'neutral';

  const acknowledge = async (item: DeliveredBlessing) => {
    if (!item.reportId) return;
    try {
      await acknowledgeReport(item.reportId);
      feedback({ tone: 'success', title: REPORT_ACK_DONE_TITLE, message: REPORT_ACK_DONE_BODY });
      refresh();
    } catch (error) {
      if (redirectIfAuthError(error, route)) return;
      const failure = blessingErrorFeedback(error, '确认失败');
      if (failure) feedback(failure);
    }
  };

  return (
    <>
      <section
        id="community-report-banner"
        data-tone={overallTone}
        data-slot="panel"
        className="warmth-report-banner rounded-xl border border-line bg-surface-raised shadow-e1"
      >
        <div className="stack-3 p-5">
          <div className="row-3 row-wrap">
            <StatusIndicator label={REPORT_TITLE} tone={overallTone} />
            <span className="flex-1" />
            <Badge tone="accent">{`${reported.length} 条`}</Badge>
          </div>
          <div className="stack-2">
            {reported.map((item) => {
              const label = reportStatusLabel(item.reportStatus);
              const content = String(item.content || '');
              return (
                <div className="warmth-report-banner__row" key={item.id}>
                  <button
                    type="button"
                    className="warmth-report-banner__item"
                    aria-label={reportDetailLabel(label)}
                    onClick={() => setDetail(item)}
                  >
                    <StatusIndicator label={label} tone={reportStatusTone(item.reportStatus)} />
                    <span className="t-secondary">{`${content.slice(0, 36)}${content.length > 36 ? '…' : ''}`}</span>
                    {item.reportResolution ? <span className="t-caption t-muted">{`· ${item.reportResolution}`}</span> : null}
                  </button>
                  {reportConcluded(item.reportStatus) && item.reportId ? (
                    <Button
                      variant="secondary"
                      size="sm"
                      icon={CheckIcon}
                      aria-label={reportAckLabel(label)}
                      onClick={() => acknowledge(item)}
                    >
                      {REPORT_ACKNOWLEDGE}
                    </Button>
                  ) : null}
                </div>
              );
            })}
          </div>
          {deliveredError ? (
            <Notice tone="warning" title={REPORT_ERROR_TITLE}>
              {REPORT_ERROR_BODY}
              <span className="row-3 row-wrap mt-2">
                <Button variant="secondary" size="sm" icon={RefreshIcon} onClick={refresh}>
                  重新加载
                </Button>
              </span>
            </Notice>
          ) : null}
          <div className="row-3 row-wrap">
            <Button variant="secondary" size="sm" iconAfter={ArrowRightIcon} onClick={onOpenReceived}>
              {REPORT_VIEW_RECEIVED}
            </Button>
          </div>
        </div>
      </section>
      <ReceivedBlessingDetail
        item={detail}
        open={Boolean(detail)}
        onOpenChange={(open) => {
          if (!open) setDetail(null);
        }}
        onChanged={refresh}
        feedback={feedback}
        route={route}
      />
    </>
  );
}