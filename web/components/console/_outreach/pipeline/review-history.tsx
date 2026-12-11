'use client';

/**
 * 审核记录（退回意见与邮件投递）—— outreach.js:310-437。
 *
 * 投稿人反馈「没收到修改意见」时，审核人原先只能整篇再退一次（制度不允许），
 * 或者翻聊天记录找原文。这里把轨迹里的意见、附件与投递状态摊开，并允许对同一轮
 * 意见重发：不改变审核状态，也不占用新一轮退回次数（D6 的补救入口）。
 *
 * `components/ui` 没有 timeline 原语（SPEC §1.5），这里自绘有序列表。
 * D4：意见 Word 一律 `requestBlob` + `useBlobDownload`，文件名走 opinionFilename。
 */
import { useCallback } from 'react';
import { Check, Download, Send, X } from 'lucide-react';
import { fullDateTime } from '@njuredcross/shared/format';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { DeliveryBadge, notifyOutreach, reportWriteFailure, useBlobDownload } from '../bits';
import { opinionFilename, outreachApi } from '../api';
import { DELIVERY_LABELS, type ChecklistItem, type DeliveryRecord, type ReviewChainView, type ReviewTrailEntry } from '../model';

function DeliveryLine({ delivery }: { delivery: DeliveryRecord | null }) {
  if (!delivery?.status) {
    return <p className="t-caption t-faint">投递结果未记录（该轮退回发生在本功能上线前，无法追溯是否送达）。</p>;
  }
  const recipients = (Array.isArray(delivery.recipients) ? delivery.recipients : [])
    .map((item) => item.to)
    .filter(Boolean)
    .join('、');
  const failures = (Array.isArray(delivery.failures) ? delivery.failures : [])
    .map((item) => item.reason || item.tag)
    .filter(Boolean)
    .join('；');
  return (
    <div className="stack-1">
      <div className="row-2 row-wrap">
        <DeliveryBadge status={delivery.status} />
        <span className="t-caption t-faint">
          {[delivery.at ? fullDateTime(delivery.at) : '', recipients].filter(Boolean).join(' · ')}
        </span>
      </div>
      {failures ? <p className="t-caption t-faint">{`未送达：${failures}`}</p> : null}
    </div>
  );
}

export function ReviewHistory({
  chain,
  checklist,
  contentId,
  title,
  onChain,
}: {
  chain: ReviewChainView | null;
  checklist: readonly ChecklistItem[];
  contentId: string;
  title: string;
  onChain: (next: ReviewChainView) => void;
}) {
  const download = useBlobDownload();

  const trail = (Array.isArray(chain?.trail) ? chain.trail : []).filter(
    (entry): entry is ReviewTrailEntry => Boolean(entry) && (entry.decision === 'return' || entry.decision === 'approve'),
  );

  const resend = useCallback(
    async (entry: ReviewTrailEntry) => {
      try {
        const payload = await outreachApi.resendOpinion(contentId, { at: entry.at });
        if (payload?.chain) onChain(payload.chain);
        if (payload?.deliveryStatus === 'sent') {
          notifyOutreach({ tone: 'success', title: '退回意见已重发', message: payload?.message || '请查看审核记录中的投递结果。' });
        } else {
          notifyOutreach({ tone: 'warning', title: '重发未成功', message: payload?.message || '请查看审核记录中的投递结果。' });
        }
      } catch (error) {
        reportWriteFailure(notifyOutreach, error, '重发意见失败');
      }
    },
    [contentId, onChain],
  );

  const downloadEntry = useCallback(
    async (entry: ReviewTrailEntry) => {
      // 轨迹里的 checklist 是 id 列表；对象形状时取 id（原生 String(obj) 永远匹配不上）。
      const checkedIds = new Set(
        (Array.isArray(entry.checklist) ? entry.checklist : []).map((row) => (typeof row === 'string' ? row : row.id)),
      );
      try {
        const { blob, disposition } = await outreachApi.opinion(contentId, {
          level: entry.level,
          levelName: entry.name || '',
          decision: String(entry.decision ?? ''),
          note: entry.note || '',
          checklist: checklist.map((item) => ({ ...item, checked: checkedIds.has(String(item.id)) })),
          opinions: Array.isArray(entry.opinions) ? entry.opinions : [],
        });
        download(blob, opinionFilename(disposition, `审核意见-${entry.level}-${title}.docx`));
        notifyOutreach({ tone: 'success', title: '审核意见已下载', message: '可直接回传给投稿人。' });
      } catch (error) {
        reportWriteFailure(notifyOutreach, error, '意见 Word 未生成');
      }
    },
    [checklist, contentId, download, title],
  );

  if (!trail.length) {
    return (
      <div className="stack-3">
        <p className="t-caption t-faint">还没有审核记录。</p>
      </div>
    );
  }

  return (
    <div className="stack-3">
      <p className="t-label">审核记录（退回意见与邮件投递）</p>
      <ol className="review-trail">
        {[...trail].reverse().map((entry, index) => {
          const isReturn = entry.decision === 'return';
          const delivery = entry.delivery && typeof entry.delivery === 'object' ? entry.delivery : null;
          const resends = Array.isArray(delivery?.resends) ? delivery.resends : [];
          const opinions = Array.isArray(entry.opinions) ? entry.opinions : [];
          const confirmed = Array.isArray(entry.checklist) ? entry.checklist.length : 0;
          return (
            <li className="review-trail__item" data-state={isReturn ? 'blocked' : 'done'} key={`${entry.level}-${entry.at ?? index}`}>
              <span className="review-trail__node" aria-hidden>
                {isReturn ? <X className="ico ico--sm" /> : <Check className="ico ico--sm" />}
              </span>
              <div className="review-trail__body stack-3">
                <div className="row-2 row-wrap row-between">
                  <b className="t-title">{`第 ${entry.level} 级 · ${entry.name || '审核'}`}</b>
                  <Badge tone={isReturn ? 'warning' : 'success'}>{isReturn ? '退回修改' : '通过'}</Badge>
                </div>
                <p className="t-caption t-faint">{fullDateTime(entry.at)}</p>
                <p className="t-caption t-faint">
                  {`审核人：${entry.reviewerName || entry.reviewer || '—'}${confirmed ? ` · 已确认 ${confirmed} 项` : ''}`}
                </p>
                {entry.note ? (
                  <div className="stack-2">
                    {String(entry.note)
                      .split('\n')
                      .map((line, lineIndex) => (
                        <p className="t-secondary" key={lineIndex}>
                          {line || '\u00a0'}
                        </p>
                      ))}
                  </div>
                ) : null}
                {opinions.length ? (
                  <ol className="review-trail__opinions">
                    {opinions.map((item, opinionIndex) => (
                      <li key={opinionIndex}>
                        {`[${item.position || '未标注位置'}] ${item.problem || ''}${item.requirement ? ` → ${item.requirement}` : ''}`}
                      </li>
                    ))}
                  </ol>
                ) : null}
                {isReturn ? <DeliveryLine delivery={delivery} /> : null}
                {resends.length ? (
                  <div className="stack-1">
                    {resends.map((item, resendIndex) => (
                      <p className="t-caption t-faint" key={resendIndex}>
                        {`第 ${item.attempt || '?'} 次重发 · ${fullDateTime(item.at)} · ${DELIVERY_LABELS[item.status ?? '']?.[0] || item.status || '未记录'}${item.by ? ` · ${item.by}` : ''}`}
                      </p>
                    ))}
                  </div>
                ) : null}
                <div className="row-2 row-wrap">
                  {isReturn ? (
                    <Button
                      variant="secondary"
                      size="sm"
                      icon={Send}
                      title="重发同一轮意见，不改变审核状态，也不占用新一轮退回次数"
                      onClick={() => void resend(entry)}
                    >
                      重发意见邮件
                    </Button>
                  ) : null}
                  <Button variant="ghost" size="sm" icon={Download} onClick={() => void downloadEntry(entry)}>
                    下载意见 Word
                  </Button>
                </div>
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}