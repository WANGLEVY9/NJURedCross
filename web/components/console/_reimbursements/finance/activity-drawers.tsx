'use client';

/**
 * 新建／编辑报销活动 (reimbursement-finance-activity.js) and
 * 调整报销活动归属 (reimbursement-finance.js:101-112).
 */
import { useEffect, useRef, useState } from 'react';
import { reimbursementActivityCategory, reimbursementCategoryOptions } from '@njuredcross/shared/reimbursement-activities';
import { useMediaQuery } from '@/components/console/use-media';
import { Button } from '@/components/ui/button';
import { Field, type FieldHandle } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { Drawer, Sheet, useDrawerDraft, type OverlayController } from '@/components/ui/overlay';
import type { ApiError } from '@/lib/api';
import { financeApi } from './finance-api';
import { financeSelection, type FinanceActivity, type FinanceItem } from './model';

const NARROW_QUERY = '(max-width: 720px)';
/** public/app/shared/reimbursement-form.js:2 — fixed on every generated form. */
const FUND_ACCOUNT = '4301011309001041656';
const UNIT_NAME = '南京大学红十字会';
const CAMPUSES = ['苏州', '仙林', '鼓楼', '浦口'];

interface ActivityValue {
  name: string;
  category: string;
  campus: string;
  date: string;
  location: string;
  participantCount: string;
  description: string;
}

const EMPTY_ACTIVITY: ActivityValue = { name: '', category: '', campus: '', date: '', location: '', participantCount: '', description: '' };

const activityValue = (item: FinanceActivity | null): ActivityValue =>
  item
    ? {
        name: item.name ?? '',
        category: item.category ? reimbursementActivityCategory(item) : '',
        campus: item.campus ?? '',
        date: item.date ?? '',
        location: item.location ?? '',
        participantCount: item.participantCount === null || item.participantCount === undefined ? '' : String(item.participantCount),
        description: item.description ?? '',
      }
    : EMPTY_ACTIVITY;

export function ActivityDrawer({
  open,
  item,
  onOpenChange,
  onSaved,
}: {
  open: boolean;
  item: FinanceActivity | null;
  onOpenChange: (open: boolean) => void;
  onSaved: () => void;
}) {
  const narrow = useMediaQuery(NARROW_QUERY);
  const [controller, setController] = useState<OverlayController | null>(null);
  const [subject, setSubject] = useState<FinanceActivity | null>(item);
  const [value, setValue] = useState<ActivityValue>(EMPTY_ACTIVITY);
  const [nameError, setNameError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const nameRef = useRef<FieldHandle | null>(null);
  const busyRef = useRef(false);

  useEffect(() => {
    if (!open) return;
    setSubject(item);
    setValue(activityValue(item));
    setNameError(null);
    setFormError(null);
    busyRef.current = false;
    setBusy(false);
  }, [open, item]);

  const guard = useDrawerDraft(controller, { isBusy: () => busyRef.current });
  const patch = (next: Partial<ActivityValue>) => setValue((previous) => ({ ...previous, ...next }));

  const submit = async () => {
    if (busyRef.current) return;
    setFormError(null);
    if (!value.name.trim()) {
      setNameError('请填写活动名称');
      nameRef.current?.focus();
      return;
    }
    setNameError(null);
    busyRef.current = true;
    setBusy(true);
    try {
      await financeApi.saveActivity({
        name: value.name.trim(),
        category: value.category.trim(),
        campus: value.campus.trim(),
        date: value.date.trim(),
        location: value.location.trim(),
        participantCount: value.participantCount.trim() === '' ? null : Number(value.participantCount),
        description: value.description.trim(),
        unitName: UNIT_NAME,
        fundAccount: FUND_ACCOUNT,
        ...(subject ? { id: subject.id, revision: subject.revision } : {}),
      });
      guard?.markSaved();
      onSaved();
    } catch (error) {
      setFormError((error as ApiError).message || '活动资料未保存。');
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const Surface = narrow ? Sheet : Drawer;

  return (
    <Surface
      open={open}
      onOpenChange={onOpenChange}
      onController={setController}
      title={(item ?? subject) ? '编辑报销活动资料' : '新建报销活动'}
      eyebrow="终审财务工作台"
      className="rb-finance"
      width={740}
      footer={
        <Button variant="primary" loading={busy} onClick={submit}>
          保存活动资料
        </Button>
      }
    >
      <div className="stack-4">
        <Field
          ref={nameRef}
          label="活动名称"
          name="financeActivityName"
          required
          maxLength={100}
          value={value.name}
          disabled={busy}
          error={nameError}
          onInput={(event) => {
            patch({ name: event.target.value });
            if (event.target.value.trim()) setNameError(null);
          }}
        />
        <div className="rb-finance__formgrid">
          <Field
            label="活动类别"
            name="financeActivityCategory"
            options={reimbursementCategoryOptions(value.category)}
            value={value.category}
            disabled={busy}
            onInput={(event) => patch({ category: event.target.value })}
          />
          <Field
            label="举办校区"
            name="financeActivityCampus"
            options={[{ value: '', label: '请选择校区' }, ...CAMPUSES.map((campus) => ({ value: campus, label: campus }))]}
            value={value.campus}
            disabled={busy}
            onInput={(event) => patch({ campus: event.target.value })}
          />
          <Field label="活动日期" name="financeActivityDate" type="date" value={value.date} disabled={busy} onInput={(event) => patch({ date: event.target.value })} />
          <Field label="地点" name="financeActivityLocation" maxLength={100} value={value.location} disabled={busy} onInput={(event) => patch({ location: event.target.value })} />
          <Field
            label="活动人数"
            name="financeActivityParticipants"
            type="number"
            min={1}
            max={100000}
            step={1}
            value={value.participantCount}
            disabled={busy}
            onInput={(event) => patch({ participantCount: event.target.value })}
          />
        </div>
        <Field
          label="活动目的与内容"
          name="financeActivityDescription"
          multiline
          rows={3}
          maxLength={1000}
          value={value.description}
          disabled={busy}
          onInput={(event) => patch({ description: event.target.value })}
        />
        <p className="t-caption t-muted">活动名称和类别用于条目分组；固定单位与经费卡信息自动填入报销表。已有报销单保留生成时的活动资料。</p>
        <div aria-live="polite">{formError ? <Notice tone="error">{formError}</Notice> : null}</div>
      </div>
    </Surface>
  );
}

export function MoveDrawer({
  entries,
  activities,
  onOpenChange,
  onSaved,
}: {
  entries: FinanceItem[] | null;
  activities: FinanceActivity[];
  onOpenChange: (open: boolean) => void;
  onSaved: () => void;
}) {
  const narrow = useMediaQuery(NARROW_QUERY);
  const [controller, setController] = useState<OverlayController | null>(null);
  const [subject, setSubject] = useState<FinanceItem[]>(entries ?? []);
  const [target, setTarget] = useState('');
  const [targetError, setTargetError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const targetRef = useRef<FieldHandle | null>(null);
  const busyRef = useRef(false);

  useEffect(() => {
    if (!entries) return;
    setSubject(entries);
    setTarget('');
    setTargetError(null);
    setFormError(null);
    busyRef.current = false;
    setBusy(false);
  }, [entries]);

  const guard = useDrawerDraft(controller, { isBusy: () => busyRef.current });

  const submit = async () => {
    if (busyRef.current || !subject.length) return;
    setFormError(null);
    if (!target) {
      setTargetError('请选择活动');
      targetRef.current?.focus();
      return;
    }
    setTargetError(null);
    busyRef.current = true;
    setBusy(true);
    try {
      await financeApi.moveItems({ selections: subject.map(financeSelection), activityId: target });
      guard?.markSaved();
      onSaved();
    } catch (error) {
      setFormError((error as ApiError).message || '活动归属未调整。');
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const Surface = narrow ? Sheet : Drawer;

  return (
    <Surface
      open={entries !== null}
      onOpenChange={onOpenChange}
      onController={setController}
      title="调整报销活动归属"
      eyebrow="终审财务工作台"
      className="rb-finance"
      width={640}
      footer={
        <Button variant="primary" loading={busy} onClick={submit}>
          保存活动归属
        </Button>
      }
    >
      <div className="stack-4">
        <p className="t-secondary">
          {`已选择 ${subject.length} 项支出。关联材料随条目整理，原申请人与原始活动记录保留。调整后需重新生成终审材料。`}
        </p>
        <Field
          ref={targetRef}
          label="调整到活动"
          name="financeMoveActivity"
          searchable
          options={[{ value: '', label: '请选择活动' }, ...activities.map((activity) => ({ value: activity.id, label: `${activity.category || '未分类'} · ${activity.name}` }))]}
          value={target}
          disabled={busy}
          error={targetError}
          onInput={(event) => {
            setTarget(event.target.value);
            if (event.target.value) setTargetError(null);
          }}
        />
        <div aria-live="polite">{formError ? <Notice tone="error">{formError}</Notice> : null}</div>
      </div>
    </Surface>
  );
}