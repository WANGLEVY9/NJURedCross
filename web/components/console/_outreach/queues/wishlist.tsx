'use client';

/**
 * 任务发布（SPEC §3.1，outreach.js:1467-1547）。
 *
 * D19：wishlist 与 claims 打的是同一个 `GET /api/console/tasks/claims`，region 由
 * `queues.tsx` 持有并共用，这里只消费 data + reload，切 tab 不重复请求。
 * 表单不在 Drawer 内（原生是页面内 region），因此**不加 draft guard**；草稿状态
 * 提升到 `queues.tsx`，切 tab 不卸载，避免 D11 类丢稿。
 *
 * 校验顺序与语气逐字保留原生：① 标题空走 inline + shake，②③④ 走 toast
 * （§3.1 明确禁止「顺手统一」成 inline）。
 */
import { useCallback, useEffect, useRef, type Dispatch, type SetStateAction } from 'react';
import { Inbox, Send } from 'lucide-react';
import type { AsyncRegionController } from '@/components/ui/async-region';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Field, type FieldHandle } from '@/components/ui/field';
import { SkeletonRows } from '@/components/ui/skeleton';
import { useFlash } from '@/components/console/flash';
import { ApiError } from '@/lib/api';
import { shake } from '@/lib/motion';
import { taskQueueApi } from '../api';
import { RegionShell, reportWriteFailure } from '../bits';
import { SKILL_NAME_FALLBACK, SKILL_OTHER, STAR_LEVELS, TASK_TYPES, type ClaimsPayload, type TaskPublishPayload } from '../model';
import { QueueRegion } from './bits';

/** 七个字段全部是字符串：SelectMenu 的 value 也是字符串，数字在提交时才转换。 */
export interface WishlistDraft {
  title: string;
  type: string;
  stars: string;
  skillRequirement: string;
  skillOther: string;
  skillStars: string;
  description: string;
}

/**
 * §3.1 要求成功后「清空全部七个字段（含隐藏 other）」，原生只清六个、保留 type。
 * 这里按冻结口径清空：`type: ''` 是安全的，服务端 `lib/attachment/tasks.js:259`
 * 用 `type || TASK_TYPES[0]` 兜底，落库值与原生默认一致。
 */
export function emptyWishlistDraft(): WishlistDraft {
  return { title: '', type: '', stars: '', skillRequirement: '', skillOther: '', skillStars: '', description: '' };
}

/** 首屏保持原生 parity：类型下拉没有空选项，默认落在第一项。 */
export function initialWishlistDraft(): WishlistDraft {
  return { ...emptyWishlistDraft(), type: TASK_TYPES[0] };
}

const TYPE_OPTIONS = TASK_TYPES.map((value) => ({ value, label: value }));
const SELF_STAR_OPTIONS = [
  { value: '', label: '（自评星级）' },
  ...STAR_LEVELS.map((item) => ({ value: String(item.level), label: `${item.level} 星 · ${item.label}（${item.hint}）` })),
];
const SKILL_OPTIONS = [{ value: '', label: '（选择所需技能）' }, ...SKILL_NAME_FALLBACK.map((value) => ({ value, label: value }))];
const SKILL_STAR_OPTIONS = [
  { value: '', label: '（选择所需星级）' },
  ...STAR_LEVELS.map((item) => ({ value: String(item.level), label: `${item.level} 星 · ${item.label}` })),
];

export function WishlistView({
  region,
  draft,
  onDraftChange,
  registerReload,
}: {
  region: AsyncRegionController<ClaimsPayload>;
  draft: WishlistDraft;
  onDraftChange: Dispatch<SetStateAction<WishlistDraft>>;
  registerReload: (reload: (() => Promise<void>) | null) => void;
}) {
  const { notify } = useFlash();
  const { reload } = region;
  const titleRef = useRef<FieldHandle | null>(null);

  useEffect(() => {
    registerReload(reload);
    return () => registerReload(null);
  }, [registerReload, reload]);

  const patch = useCallback(
    (next: Partial<WishlistDraft>) => {
      onDraftChange((previous) => ({ ...previous, ...next }));
    },
    [onDraftChange],
  );

  const publish = useCallback(async () => {
    const body: TaskPublishPayload = {
      title: draft.title.trim(),
      description: draft.description.trim(),
      type: draft.type,
      stars: Number(draft.stars) || 0,
      skillRequirement: draft.skillRequirement,
      skillRequirementOther: draft.skillRequirement === SKILL_OTHER ? draft.skillOther.trim() : '',
      skillStars: Number(draft.skillStars) || 0,
    };
    if (!body.title) {
      titleRef.current?.setError('请填写任务标题');
      shake(titleRef.current?.control ?? null);
      return;
    }
    if (!body.skillRequirement) {
      notify({ tone: 'warning', title: '请选择技能要求', message: '任务需要标注所需技能方向。' });
      return;
    }
    if (body.skillRequirement === SKILL_OTHER && !body.skillRequirementOther) {
      notify({ tone: 'warning', title: '请填写技能名称', message: '选择「其他」时需手动填写。' });
      return;
    }
    if (!body.skillStars) {
      notify({ tone: 'warning', title: '请选择所需技能星级', message: '任务需要标注要求的星级。' });
      return;
    }
    try {
      // Button 的 async onClick 自带 busy + 防重复提交，不再手工 runWithLoading。
      const res = await taskQueueApi.publish(body);
      notify({ tone: 'success', title: '任务已发布', message: res.message || body.title });
      titleRef.current?.setError(null);
      onDraftChange(emptyWishlistDraft());
      await reload();
    } catch (error) {
      if (error instanceof ApiError) notify({ tone: 'warning', title: '发布未成功', message: error.message });
      else reportWriteFailure(notify, error, '发布失败');
    }
  }, [draft, notify, onDraftChange, reload]);

  return (
    <RegionShell<ClaimsPayload> region={region} errorTitle="任务发布页无法加载" skeleton={<SkeletonRows count={5} />}>
      {(payload) => {
        const open = (payload.pending ?? []).length;
        const reviewed = (payload.reviewed ?? []).length;
        return (
          <div className="stack-6">
            <QueueRegion
              label="心愿清单"
              title="发布任务"
              description="成员会在「宣传广场 · 任务申领」里看到这些任务并申领；申领后仍需你在「任务审核」里通过，才算正式接单。"
              actions={
                <Badge icon={Inbox} tone={open ? 'warning' : 'neutral'}>
                  {`待审核申领 ${open} 条`}
                </Badge>
              }
            >
              <div className="stack-4">
                <div className="wscols">
                  <Field
                    ref={titleRef}
                    label="任务标题"
                    name="task-title"
                    required
                    maxLength={60}
                    placeholder="如：秋季急救培训现场摄影"
                    hint="一句话说清要做什么"
                    value={draft.title}
                    onInput={(event) => {
                      titleRef.current?.setError(null);
                      patch({ title: event.target.value });
                    }}
                  />
                  <Field label="任务类型" name="task-type" options={TYPE_OPTIONS} value={draft.type} onInput={(event) => patch({ type: event.target.value })} />
                </div>
                <Field
                  label="星级要求（发布人自评）"
                  name="task-stars"
                  options={SELF_STAR_OPTIONS}
                  hint="1 星=了解即可，5 星=需要专家级成员"
                  value={draft.stars}
                  onInput={(event) => patch({ stars: event.target.value })}
                />
                <div className="wscols">
                  <Field
                    label="技能要求"
                    name="task-skill"
                    required
                    options={SKILL_OPTIONS}
                    hint="与成员技能认证同一套字典；选「其他」可手填。"
                    value={draft.skillRequirement}
                    onInput={(event) => patch({ skillRequirement: event.target.value })}
                  />
                  <Field
                    label="所需技能星级"
                    name="task-skill-stars"
                    required
                    options={SKILL_STAR_OPTIONS}
                    value={draft.skillStars}
                    onInput={(event) => patch({ skillStars: event.target.value })}
                  />
                </div>
                {draft.skillRequirement === SKILL_OTHER ? (
                  <Field
                    label="技能名称（其他）"
                    name="task-skill-other"
                    maxLength={30}
                    placeholder="请填写技能名称"
                    value={draft.skillOther}
                    onInput={(event) => patch({ skillOther: event.target.value })}
                  />
                ) : null}
                <Field
                  label="任务说明"
                  name="task-desc"
                  multiline
                  rows={3}
                  maxLength={400}
                  placeholder="做什么、什么时候、交付什么"
                  value={draft.description}
                  onInput={(event) => patch({ description: event.target.value })}
                />
                <div className="row-3 row-wrap">
                  <Button variant="primary" icon={Send} onClick={publish}>
                    发布任务
                  </Button>
                  <span className="flex-1" />
                </div>
              </div>
            </QueueRegion>
            <p className="t-caption t-faint">{`历史上已有 ${reviewed} 条申领被处理过；发布与审核记录都会写进审计日志。`}</p>
          </div>
        );
      }}
    </RegionShell>
  );
}