'use client';

/**
 * 我的个人资料 — port of the `loadProfile` block that me-birthday.js:150-260 and
 * me-legacy.js:89-147 share byte for byte. Both branches render the same form,
 * so there is one component here.
 *
 * Writes go through `updateAccountProfile` (lib/auth.ts), never a hand-rolled
 * PATCH: the frozen auth layer clears its cache, backfills from the PATCH
 * response and dispatches `account-profile-updated`, which the shell's
 * profile-reminder listens for. Bypassing it would leave the shell banner stale.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { profileConflictMessage } from '@njuredcross/shared/profile-completeness';
import { getAccountProfile, updateAccountProfile, type AccountPayload } from '@/lib/auth';
import { useAsyncRegion } from '@/components/ui/async-region';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ErrorState } from '@/components/ui/error-state';
import { Field, ReadonlyField, type FieldHandle, type FieldOption } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { Panel } from '@/components/ui/panel';
import { SkeletonBlock } from '@/components/ui/skeleton';
import type { BlessingFeedbackSink } from '@/components/portal/blessing-letter';
import { canonicalCertificate, certificateSelectOptions } from './certificates';
import { readProfile, text, type ProfileView } from './me-data';

export function ProfilePanel({ push }: { push: BlessingFeedbackSink }) {
  // Native calls loadProfile({fresh:true}) on mount and on retry, but
  // {fresh:false} right after a save: the PATCH response already backfilled the
  // cache, so a second sync GET would be wasted.
  const afterSave = useRef(false);
  const load = useCallback(() => {
    const fresh = !afterSave.current;
    afterSave.current = false;
    return getAccountProfile({ fresh });
  }, []);
  const region = useAsyncRegion<AccountPayload>({ load });
  const { data, error, loading, reload } = region;

  // Native rebuilds every field on each load; remounting re-seeds defaultValue.
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    if (data) setRevision((value) => value + 1);
  }, [data]);

  const onSaved = useCallback(async () => {
    afterSave.current = true;
    await reload();
  }, [reload]);

  return (
    <div id="member-profile" className="member-anchor" aria-busy={loading || undefined}>
      {error ? (
        <ErrorState title="个人资料暂不可用" error={error} onRetry={() => void reload()} />
      ) : data ? (
        <ProfileForm key={revision} view={readProfile(data)} push={push} onSaved={onSaved} />
      ) : (
        <Panel title="我的个人资料">
          <div className="stack-4">
            <p className="t-caption" role="status">正在加载个人资料…</p>
            <SkeletonBlock className="h-32" />
            <SkeletonBlock className="h-16" />
            <div className="formgrid profile-fields" aria-hidden>
              {Array.from({ length: 10 }, (_, index) => (
                <SkeletonBlock key={index} className="h-20" />
              ))}
            </div>
            <SkeletonBlock className="h-32" />
          </div>
        </Panel>
      )}
    </div>
  );
}

function ProfileForm({ view, push, onSaved }: { view: ProfileView; push: BlessingFeedbackSink; onSaved: () => Promise<void> }) {
  const { account, mapping } = view;
  const options = mapping.options ?? {};
  const readonly = mapping.readonly ?? {};
  const student = account.role === 'member';
  const localPart = text(account.email).split('@')[0] || '';
  const inferredId = /^[0-9]{6,20}$/.test(localPart) ? localPart : '';
  const certificateValue = text(account.certificate) || text(readonly.firstAid) || '';

  const realName = useRef<FieldHandle>(null);
  const studentId = useRef<FieldHandle>(null);
  const phone = useRef<FieldHandle>(null);
  const department = useRef<FieldHandle>(null);
  const grade = useRef<FieldHandle>(null);
  const gender = useRef<FieldHandle>(null);
  const campus = useRef<FieldHandle>(null);
  const notificationEmail = useRef<FieldHandle>(null);
  const wechat = useRef<FieldHandle>(null);
  const qq = useRef<FieldHandle>(null);
  const certificate = useRef<FieldHandle>(null);

  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const savingRef = useRef(false);

  const choose = (key: string, value: string): FieldOption[] | null => {
    const list = options[key];
    if (!list?.length) return null;
    const placeholder = key === 'department' || key === 'gender' ? '请选择' : '暂不填写';
    return [{ value: '', label: placeholder }, ...new Set([...(value ? [value] : []), ...list])];
  };

  const submit = async () => {
    if (savingRef.current) return;
    const handles = [realName, studentId, phone, department, grade, gender, campus, notificationEmail, wechat, qq, certificate];
    if (handles.some((handle) => !(handle.current?.control?.reportValidity() ?? true))) return;
    savingRef.current = true;
    setSaving(true);
    setSaveError(null);
    try {
      const values: Record<string, string> = {
        certificate: certificate.current?.value ?? '',
        gender: gender.current?.value ?? '',
        campus: campus.current?.value ?? '',
        notificationEmail: (notificationEmail.current?.value ?? '').trim(),
        wechat: wechat.current?.value ?? '',
        qq: qq.current?.value ?? '',
        realName: realName.current?.value ?? '',
        ...(student ? { studentId: studentId.current?.value ?? '' } : {}),
        phone: phone.current?.value ?? '',
        department: department.current?.value ?? '',
        grade: grade.current?.value ?? '',
      };
      const changes = Object.fromEntries(
        Object.entries(values).filter(([key, value]) => {
          const previous = key === 'certificate' ? certificateValue : text(account[key]);
          return value.trim() !== previous.trim();
        }),
      );
      const result = await updateAccountProfile(changes);
      push({ tone: 'success', title: '资料已保存', message: text(result.message) });
      await onSaved();
    } catch (error) {
      setSaveError((error as Error | null)?.message || '资料保存失败，请重试。');
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const state = text(mapping.state);
  const stateNotice =
    state === '已同步'
      ? '已与志愿服务平台个人主页关联。可在此修改个人资料。'
      : state === '需人工核验'
        ? profileConflictMessage(mapping)
        : state === '待重试'
          ? '志愿资料同步暂未完成。已保存的修改会在下次打开会员中心时重试。'
          : '完成邮箱、学号和姓名核验后，自动关联志愿服务平台个人主页。';

  const identity: [string, string][] = [
    ['已验证邮箱', text(account.email) || '未设置'],
    ['会员身份码', text(account.memberCode) || '管理账号'],
    ['账号 ID', text(account.accountId) || text(account.username)],
  ];

  return (
    <Panel
      title="我的个人资料"
      actions={<Badge tone="accent">{student ? '普通用户' : account.role === 'super_admin' ? '超级管理员' : '管理员'}</Badge>}
    >
      <form
        className="pf-form"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <section className="pf-section">
          <div className="pf-section__head">
            <h3 className="pf-section__title">账号信息</h3>
          </div>
          <dl className="pf-identity">
            {identity.map(([label, value]) => (
              <div className="pf-identity__item" key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section className="pf-section">
          <div className="pf-section__head">
            <h3 className="pf-section__title">基本资料</h3>
          </div>
          <div className="formgrid profile-fields pf-grid">
            <Field
              ref={realName}
              label="真实姓名"
              name="realName"
              defaultValue={text(account.realName)}
              maxLength={40}
              required={student}
              disabled={Boolean(account.realName)}
              autoComplete="name"
              placeholder="请填写本人真实姓名"
            />
            <Field
              ref={studentId}
              label="学号"
              name="studentId"
              defaultValue={text(account.studentId) || inferredId}
              maxLength={20}
              required={student}
              disabled={Boolean(account.studentId) || !student}
            />
            <Field
              ref={phone}
              label="手机号"
              name="phone"
              required
              type="tel"
              defaultValue={text(account.phone)}
              maxLength={21}
              autoComplete="tel"
              placeholder="仅供必要的活动联系使用"
            />
            <Field
              ref={department}
              label="院系"
              name="department"
              required
              defaultValue={text(account.department)}
              maxLength={60}
              options={choose('department', text(account.department))}
              autoComplete="organization"
            />
            <Field
              ref={grade}
              label="年级（选填）"
              name="grade"
              defaultValue={text(account.grade)}
              maxLength={20}
              options={choose('grade', text(account.grade))}
              placeholder="例如：2023 级本科"
            />
            <Field
              ref={gender}
              label="性别"
              name="gender"
              required
              defaultValue={text(account.gender)}
              options={choose('gender', text(account.gender))}
            />
            <Field
              ref={campus}
              label="校区"
              name="campus"
              required
              defaultValue={text(account.campus)}
              options={choose('campus', text(account.campus))}
            />
            <Field ref={wechat} label="微信" name="wechat" required defaultValue={text(account.wechat)} maxLength={60} />
            <Field ref={qq} label="QQ" name="qq" required defaultValue={text(account.qq)} maxLength={20} inputMode="numeric" />
            <Field
              ref={certificate}
              label="急救证"
              name="certificate"
              required
              defaultValue={canonicalCertificate(certificateValue) ? certificateValue : ''}
              options={[{ value: '', label: '请选择急救证情况' }, ...certificateSelectOptions(options.certificate, certificateValue)]}
            />
          </div>
        </section>

        <section className="pf-section">
          <div className="pf-section__head">
            <h3 className="pf-section__title">通知偏好</h3>
          </div>
          <div className="pf-preference">
            <div className="pf-preference__field">
              <Field
                ref={notificationEmail}
                label="收信邮箱（选填）"
                name="notificationEmail"
                type="email"
                defaultValue={text(account.notificationEmail)}
                maxLength={160}
                autoComplete="email"
              />
            </div>
            <div className="pf-preference__aside">
              <span className="pf-preference__aside-label">投递说明</span>
              <p className="pf-preference__note">平台通知邮件将发到此邮箱；留空则使用校园邮箱。</p>
            </div>
          </div>
        </section>

        {readonly.division || readonly.totalHours ? (
          <section className="pf-section">
            <div className="pf-section__head">
              <h3 className="pf-section__title">志愿资料</h3>
            </div>
            {/* Admin-maintained: the server rejects edits to these, so they are
                read-only information rather than disabled inputs. */}
            <div className="pf-identity pf-identity--compact">
              <ReadonlyField label="所属部门" name="division" value={String(readonly.division ?? '').trim() || '未登记'} />
              <ReadonlyField label="总志愿时长" name="totalHours" value={text(readonly.totalHours) || '未登记'} />
            </div>
          </section>
        ) : null}

        <Notice tone={state === '已同步' ? 'success' : 'info'}>{stateNotice}</Notice>
        <p className="pf-footnote">真实姓名与学号绑定后不可自行修改；个人资料可随时补充。</p>
        <div aria-live="polite">{saveError ? <Notice tone="error">{saveError}</Notice> : null}</div>
        <div className="pf-actions">
          <Button type="submit" variant="primary" loading={saving}>保存个人资料</Button>
        </div>
      </form>
    </Panel>
  );
}