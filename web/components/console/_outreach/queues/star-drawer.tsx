'use client';

/**
 * 技能通过定星抽屉（SPEC §3.2，替换 outreach.js:1621 的 `window.prompt`）。
 *
 * §5.0 第 2 行：**禁止用 `requestText` 收数字**（会放行 `3.5` / `abc`）。这里用
 * `Drawer width={420}` + 1..5 的枚举 Field，并保留原生 `Number()` 的整数区间校验。
 *
 * NOTES §11.30：成功分支必须先 `markSaved()` + 清 busy 再 `close()`，否则
 * `draft.ts:70` 的 `isBusy()` 会把关闭请求直接拒掉；成功后只 markSaved，不 release。
 */
import { useCallback, useRef, useState } from 'react';
import { Star } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Field, type FieldHandle } from '@/components/ui/field';
import { Drawer, useDrawerDraft, type OverlayController } from '@/components/ui/overlay';
import { ApiError } from '@/lib/api';
import { shake } from '@/lib/motion';
import { skillQueueApi } from '../api';
import { notifyOutreach, reportWriteFailure } from '../bits';
import type { SkillRow } from '../model';

const LEVEL_OPTIONS = [1, 2, 3, 4, 5].map((level) => ({ value: String(level), label: `${level} 星` }));

export function StarDrawer({
  skill,
  onClosed,
  onDone,
}: {
  skill: SkillRow;
  /** overlay 真正关闭后回调，父级此时才卸载本组件。 */
  onClosed: () => void;
  onDone: () => void | Promise<void>;
}) {
  const [open, setOpen] = useState(true);
  const [controller, setController] = useState<OverlayController | null>(null);
  const [level, setLevel] = useState(String(skill.selfStars || 3));
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const doneRef = useRef(false);
  const levelRef = useRef<FieldHandle | null>(null);

  const guard = useDrawerDraft(controller, {
    readExtraState: () => ({ level }),
    isBusy: () => busyRef.current,
  });

  const close = useCallback(() => setOpen(false), []);

  const submit = useCallback(async () => {
    if (busyRef.current) return;
    const finalLevel = Number(level);
    if (!Number.isInteger(finalLevel) || finalLevel < 1 || finalLevel > 5) {
      notifyOutreach({ tone: 'warning', title: '星级无效', message: '请输入 1-5 之间的整数。' });
      shake(levelRef.current?.control ?? null);
      return;
    }
    busyRef.current = true;
    setBusy(true);
    try {
      const res = await skillQueueApi.review(skill.id, { decision: 'approve', level: finalLevel });
      guard?.markSaved();
      busyRef.current = false;
      setBusy(false);
      notifyOutreach({ tone: 'success', title: '已通过', message: res.message || `${skill.name} → ${finalLevel} 星` });
      doneRef.current = true;
      close();
    } catch (error) {
      busyRef.current = false;
      setBusy(false);
      if (error instanceof ApiError) notifyOutreach({ tone: 'warning', title: '审核未生效', message: error.message });
      else reportWriteFailure(notifyOutreach, error, '技能审核失败');
    }
  }, [close, guard, level, skill.id, skill.name]);

  return (
    <Drawer
      open={open}
      eyebrow="技能审核"
      title={`通过技能「${skill.name}」`}
      description={`确认最终星级（1-5，自评 ${skill.selfStars ?? 0} 星）`}
      width={420}
      onController={setController}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) {
          onClosed();
          if (doneRef.current) void onDone();
        }
      }}
      footer={
        <>
          <span className="flex-1" />
          <Button variant="ghost" onClick={close}>
            取消
          </Button>
          <Button variant="primary" icon={Star} loading={busy} onClick={() => void submit()}>
            确认定星
          </Button>
        </>
      }
    >
      <div className="stack-4">
        <Field ref={levelRef} label="最终星级" name="skill-level" options={LEVEL_OPTIONS} value={level} onInput={(event) => setLevel(event.target.value)} />
        <p className="t-caption t-faint">{`自评 ${skill.selfStars ?? 0} 星，通过后账号技能星级取已通过技能的最高星。`}</p>
      </div>
    </Drawer>
  );
}