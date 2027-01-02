'use client';

/**
 * `/console/reimbursements` is a dispatcher, not a page (reimbursements.js:19-24).
 * The same URL renders two different workspaces:
 *   - the initial-review queue, when the account may review initially AND the
 *     URL asks for it (`?view=initial` or `?request=<id>`);
 *   - otherwise the finance workspace, when it is enabled and the account holds
 *     any of final / view / payment.
 * With full permissions the bare URL therefore lands on finance, not the queue.
 *
 * Frozen by the main agent. Queue and finance implementers own their own
 * components and stylesheets and must not edit this branch.
 */
import { financeAccessNotice } from '@njuredcross/shared/reimbursement-finance-contract';
import { useSearchParams } from 'next/navigation';
import { useAsyncRegion } from '@/components/ui/async-region';
import { ErrorState } from '@/components/ui/error-state';
import { Notice } from '@/components/ui/notice';
import { PageHead } from '@/components/ui/panel';
import { SkeletonRows } from '@/components/ui/skeleton';
import { reimbursementsApi, may, type ReimbursementConfig } from './api';
import { InitialQueue } from './queue';
import { FinanceWorkspace } from './finance';

export function ReimbursementDispatcher() {
  const params = useSearchParams();
  const { data, error, loading, loaded, reload } = useAsyncRegion<ReimbursementConfig>({
    load: reimbursementsApi.config,
  });

  if (loading && !loaded) return <SkeletonRows count={4} />;
  if (error) return <ErrorState title="报销审核尚不可用" error={error} onRetry={() => void reload()} />;
  if (!data) return null;

  const accessNotice = financeAccessNotice(data);
  if (accessNotice) {
    return (
      <div className="wspad">
        <PageHead label="财务报销" title="报销材料审核" />
        <Notice tone="neutral">{accessNotice}</Notice>
      </div>
    );
  }

  const workflow = data.workflow;
  const asksForQueue = params.get('view') === 'initial' || params.has('request');
  const initialQueue = may(workflow, 'initial') && asksForQueue;
  const financeEnabled =
    workflow?.financeWorkspace === true &&
    (may(workflow, 'final') || may(workflow, 'view') || may(workflow, 'payment'));

  if (!initialQueue && financeEnabled) return <FinanceWorkspace config={data} />;
  return <InitialQueue config={data} />;
}