'use client';

/**
 * 活动资料 create/edit drawer — reimbursement-summary.js:249. The finance
 * workspace keeps the category field; the legacy flow omits it. Saving only
 * requires a name; the form-generation gate checks the rest.
 */
import { useEffect, useRef, useState } from 'react';
import { reimbursementActivityCategory, reimbursementCategoryOptions } from '@njuredcross/shared/reimbursement-activities';
import { REIMBURSEMENT_FORM_FUND_ACCOUNT } from '@njuredcross/shared/reimbursement-form';
import { Button } from '@/components/ui/button';
import { Field, type FieldHandle } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { Drawer, useDrawerDraft, type OverlayController } from '@/components/ui/overlay';
import type { ApiError } from '@/lib/api';
import { reimbursementsApi, type ReimbursementActivityRecord } from '../api';

const CAMPUS_OPTIONS = [
  { value: '', label: '请选择校区' },
  ...['苏州', '仙林', '鼓楼', '浦口'].map((value) => ({ value, label: `${value}校区` })),
];

interface ActivityFields {
  name: string;
  category: string;
  campus: string;
  date: string;
  location: string;
  participantCount: string;
  description: string;
}

const fieldsFrom = (item: ReimbursementActivityRecord | null): ActivityFields => ({
  name: item?.name ?? '',
  category: item?.category ? reimbursementActivityCategory(item) : '',
  campus: item?.campus ?? '',
  date: item?.date ?? '',
  location: item?.location ?? '',
  participantCount: item?.participantCount != null ? String(item.participantCount) : '',
  description: item?.description ?? '',
});

export function ActivityEditDrawer({
  open,
  item,
  useWorkspace,
  onOpenChange,
  onSaved,
}: {
  open: boolean;
  item: ReimbursementActivityRecord | null;
  useWorkspace: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved: (activity: ReimbursementActivityRecord) => void;
}) {
  const [controller, setController] = useState<OverlayController | null>(null);
  const [fields, setFields] = useState<ActivityFields>(() => fieldsFrom(item));
  const [nameError, setNameError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const nameRef = useRef<FieldHandle | null>(null);
  const busyRef = useRef(false);
  const draftRef = useRef(fields);
  useEffect(() => {
    draftRef.current = fields;
  });

  useEffect(() => {
    if (!open) return;
    setFields(fieldsFrom(item));
    setNameError(null);
    setFormError(null);
    setSaving(false);
    busyRef.current = false;
  }, [open, item]);

  const guard = useDrawerDraft(controller, { readFields: () => draftRef.current, isBusy: () => busyRef.current });

  const patch = (key: keyof ActivityFields, value: string) => {
    setFields((previous) => ({ ...previous, [key]: value }));
    if (key === 'name' && value.trim()) setNameError(null);
  };

  const save = async () => {
    if (busyRef.current) return;
    if (!fields.name.trim()) {
      setNameError('请填写活动名称');
      nameRef.current?.focus();
      return;
    }
    setFormError(null);
    busyRef.current = true;
    setSaving(true);
    try {
      const body: Record<string, unknown> = Object.fromEntries(Object.entries(fields).map(([key, value]) => [key, value.trim()]));
      body.unitName = '南京大学红十字会';
      body.fundAccount = REIMBURSEMENT_FORM_FUND_ACCOUNT;
      if (!useWorkspace) delete body.category;
      body.participantCount = body.participantCount === '' ? null : Number(body.participantCount);
      const result = await reimbursementsApi.saveActivity({ ...body, ...(item ? { id: item.id, revision: item.revision } : {}) });
      guard?.markSaved();
      onSaved(result.activity);
    } catch (error) {
      setFormError((error as ApiError)?.message || '活动资料未保存，请重试。');
    } finally {
      busyRef.current = false;
      setSaving(false);
    }
  };

  const categoryOptions = reimbursementCategoryOptions(item?.category ? reimbursementActivityCategory(item) : '');

  return (
    <Drawer
      open={open}
      onOpenChange={onOpenChange}
      onController={setController}
      title={item ? '编辑活动资料' : '新建活动资料'}
      eyebrow="财务报销"
      className="rb-summary"
      width={680}
      footer={
        <Button variant="primary" onClick={save} loading={saving} disabled={saving}>
          保存活动资料
        </Button>
      }
    >
      <div className="stack-4">
        <p className="t-secondary">可先保存名称；生成报销表前须补齐下列活动资料。</p>
        <Field
          ref={nameRef}
          label="活动名称"
          name="activityName"
          required
          maxLength={100}
          value={fields.name}
          error={nameError}
          disabled={saving}
          onInput={(event) => patch('name', event.target.value)}
        />
        <div className="rb-summary__formgrid">
          <Field label="活动类别" name="activityCategory" options={categoryOptions} value={fields.category} disabled={saving} onInput={(event) => patch('category', event.target.value)} />
          <Field label="活动举办校区" name="activityCampus" options={CAMPUS_OPTIONS} value={fields.campus} disabled={saving} onInput={(event) => patch('campus', event.target.value)} />
          <Field label="活动日期" name="activityDate" type="date" value={fields.date} disabled={saving} onInput={(event) => patch('date', event.target.value)} />
          <Field label="活动地点" name="activityLocation" maxLength={100} value={fields.location} disabled={saving} onInput={(event) => patch('location', event.target.value)} />
          <Field
            label="活动人数"
            name="activityParticipants"
            type="number"
            min={1}
            max={100000}
            step={1}
            value={fields.participantCount}
            disabled={saving}
            onInput={(event) => patch('participantCount', event.target.value)}
          />
        </div>
        <Field
          label="开展活动目的及内容"
          name="activityDescription"
          multiline
          rows={4}
          maxLength={1000}
          value={fields.description}
          disabled={saving}
          onInput={(event) => patch('description', event.target.value)}
        />
        <div aria-live="polite">{formError ? <Notice tone="error">{formError}</Notice> : null}</div>
      </div>
    </Drawer>
  );
}