'use client';

import type { ReactNode } from 'react';
import type { ReimbursementHistoryEntry } from '../api';
import { reimbursementAmount } from '../api';
import { amountText, dateTime, type QueueRequest } from './model';
import { DetailList, Disclosure } from './bits';

const HISTORY_ACTIONS: Record<string, string> = {
  submit: '提交申请',
  resubmit: '补充后重新提交',
  approve: '原一级审核通过',
  return: '退回补充',
  'initial-approve': '初审通过并送复审',
  'initial-return': '初审退回申请人补充',
  'final-approve': '复审通过／待打款',
  'final-return': '复审退回初审',
  'payment-recorded': '登记已打款',
  'finance-item-moved': '调整条目所属活动',
  'finance-request-edited': '终审修改申请信息',
  'finance-item-paid': '登记条目已打款',
};

const EDIT_ROWS: [string, string][] = [
  ['activityNameSnapshot', '活动名称'],
  ['activityId', '关联活动'],
  ['amountCents', '报销金额'],
  ['purpose', '事由'],
  ['expenseDate', '活动日期'],
  ['voucherNote', '特殊情况说明'],
  ['initialAssignment', '校区'],
  ['expenseItems', '物品及用途'],
];

interface HistoryChanges {
  before?: Record<string, unknown>;
  after?: Record<string, unknown>;
}

type QueueHistoryEntry = ReimbursementHistoryEntry & { changes?: HistoryChanges };

function editValue(key: string, value: unknown): string {
  if (key === 'amountCents') return amountText(value as number);
  if (key === 'initialAssignment') return (value as { campus?: string } | null)?.campus || '未填写';
  if (key === 'expenseItems') {
    const rows = (value as QueueRequest['expenseItems']) || [];
    return rows
      .map((row) => {
        const rail = row.railJourney;
        return `${row.category ? `${row.category} · ` : ''}${row.label} · ${reimbursementAmount(row.amountCents ?? 0)}${
          rail ? ` · ${rail.fromStation}-${rail.toStation}（${rail.journey}）` : ''
        }${row.note ? ` · ${row.note}` : ''}`;
      })
      .join('；');
  }
  return (value as string) || '未填写';
}

function EditsDetail({ changes }: { changes?: HistoryChanges }) {
  if (!changes) return null;
  const rows = EDIT_ROWS.filter(([key]) => JSON.stringify(changes.before?.[key]) !== JSON.stringify(changes.after?.[key])).map(
    ([key, label]) => [label, `${editValue(key, changes.before?.[key])} → ${editValue(key, changes.after?.[key])}`] as [string, ReactNode],
  );
  if (!rows.length) return null;
  return (
    <Disclosure summary="查看审核修改记录">
      <DetailList rows={rows} />
    </Disclosure>
  );
}

/** requestInfo() — reimbursement-details.js:180. Read-only half of the review sidebar. */
export function RequestInfo({ request: item }: { request: QueueRequest }) {
  const history = (item.history || []) as QueueHistoryEntry[];
  return (
    <div className="stack-4">
      <DetailList
        rows={[
          ['申请编号', item.code],
          ['申请人', item.name],
          ['报销金额', reimbursementAmount(item.amountCents)],
          ['事由', item.purpose],
          ['状态', item.statusLabel],
          ['材料版本', `第 ${item.revision} 版`],
          ...(item.initialAssignment
            ? ([
                ['活动举办校区', item.initialAssignment.campus],
                ['初审人', item.initialAssignment.name],
              ] as [string, ReactNode][])
            : []),
          ['关联活动', item.activityName || (item.activityId ? '已关联活动' : '未关联')],
          ['活动日期', item.expenseDate || '未填写'],
          ['特殊情况说明', item.voucherNote || '未填写'],
          ...(item.paymentRecord
            ? ([
                ['实际打款日期', item.paymentRecord.paidDate],
                ['登记打款金额', amountText(item.paymentRecord.amountCents)],
                ['打款登记人员', item.paymentRecord.actor],
                ['打款凭证编号', item.paymentRecord.reference || '未填写'],
              ] as [string, ReactNode][])
            : []),
        ]}
      />
      {item.expenseItems?.length ? (
        <section className="stack-2">
          <h3 className="t-h4 text-ink">逐项支出</h3>
          {item.expenseItems.map((row) => (
            <p className="t-secondary text-ink-secondary" key={row.id}>
              {`${row.category ? `${row.category} · ` : ''}${row.label} · ${reimbursementAmount(row.amountCents ?? 0)}${row.note ? ` · ${row.note}` : ''}`}
            </p>
          ))}
        </section>
      ) : null}
      <Disclosure summary="提交与审核记录" className="rb-queue__history">
        <div className="stack-3">
          {history.map((event, index) => (
            <div className="stack-2" key={`${event.at}-${event.action}-${index}`}>
              <p className="t-caption t-muted">
                {`${dateTime(event.at)} · ${HISTORY_ACTIONS[event.action] || event.action} · ${event.actor || '未记录操作人'} · 第 ${event.revision} 版${event.note ? ` · ${event.note}` : ''}`}
              </p>
              <EditsDetail changes={event.changes} />
            </div>
          ))}
        </div>
      </Disclosure>
    </div>
  );
}