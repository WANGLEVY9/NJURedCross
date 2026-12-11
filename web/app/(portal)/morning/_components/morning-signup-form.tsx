'use client';

/**
 * The signup form — port of buildMorningSignupForm
 * (public/app/portal/morning-form.js:70-362), including morningIdentityPanel.
 *
 * The validation chain is native's: clear all four error slots, run every check,
 * mark all of them, then shake and focus only the FIRST invalid one. Consent is
 * not a field error — it shakes and warns, and never moves focus.
 *
 * The form owns its submit button (native does too); the drawer footer only
 * carries 关闭 / 编辑资料 / 退出计划. `snapshot()` and `isBusy()` feed the frozen
 * draft guard, because the campus radiogroup, the tag chips and the Radix
 * checkboxes are not input/textarea/select nodes and fieldSnapshot cannot see them.
 */
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/controls';
import { Field, type FieldHandle } from '@/components/ui/field';
import { Notice, type NoticeTone } from '@/components/ui/notice';
import { shellIcon } from '@/components/shell/icons';
import type { ErrorLike } from '@/lib/api';
import { shake } from '@/lib/motion';
import {
  submitMorningCard,
  type MorningCardView,
  type MorningProfile,
  type MorningSubmitPayload,
} from '../_lib/morning-api';
import { CampusField, type CampusFieldHandle } from './campus-field';
import { MorningDefinitionList, MorningLiveRegion, morningErrorNotice } from './morning-bits';
import { MorningTagPicker, type MorningTagPickerHandle } from './morning-tag-picker';
import { useAuthRedirect } from '@/components/portal/session-gate';
import { CAMPUS_OPTIONS, MORNING_NOTE_MAX_LENGTH, MORNING_NICKNAME_MAX_LENGTH, normalizeSelectedTags } from './morning-format';

const ArrowRightIcon = shellIcon('arrowRight');

interface FormNotice {
  tone: NoticeTone;
  title: string;
  body: string;
}

interface FieldErrors {
  nickname: string | null;
  campus: string | null;
  tags: string | null;
  note: string | null;
}

const NO_ERRORS: FieldErrors = { nickname: null, campus: null, tags: null, note: null };

export interface MorningSignupFormHandle {
  snapshot: () => unknown;
  isBusy: () => boolean;
}

export interface MorningSignupFormProps {
  profile: MorningProfile;
  card: MorningCardView | null;
  onSubmitted: (card: MorningCardView, payload: MorningSubmitPayload) => void;
}

function MorningIdentityPanel({ profile }: { profile: MorningProfile }) {
  return (
    <section className="morning-identity">
      <div className="stack-2">
        <p className="t-label">报名身份</p>
        <p className="t-caption t-muted">身份信息来自账号资料，仅本人和管理员可见。</p>
      </div>
      <MorningDefinitionList
        rows={[
          ['真实姓名', profile.realName || '—'],
          ['性别', profile.gender || '—'],
          ['学号', profile.studentId || '—'],
          ['学院', profile.department || '未填写'],
          ['年级', profile.grade || '未填写'],
          ['联系邮箱', profile.email || '—'],
        ]}
      />
    </section>
  );
}

export const MorningSignupForm = forwardRef<MorningSignupFormHandle, MorningSignupFormProps>(function MorningSignupForm(
  { profile, card, onSubmitted },
  ref,
) {
  const [nickname, setNickname] = useState(card?.nickname || '');
  const [campus, setCampus] = useState(() => {
    const fromCard = card?.campus ?? '';
    if ((CAMPUS_OPTIONS as readonly string[]).includes(fromCard)) return fromCard;
    return (CAMPUS_OPTIONS as readonly string[]).includes(profile.campus) ? profile.campus : '';
  });
  const [tags, setTags] = useState<string[]>(() => normalizeSelectedTags(card?.interestTags));
  const [note, setNote] = useState(card?.note || '');
  const [showDepartment, setShowDepartment] = useState(Boolean(profile.department) && card?.showDepartment === true);
  const [showGrade, setShowGrade] = useState(Boolean(profile.grade) && card?.showGrade === true);
  const [consent, setConsent] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>(NO_ERRORS);
  const [notice, setNotice] = useState<FormNotice | null>(null);
  const [busy, setBusy] = useState(false);

  const nicknameRef = useRef<FieldHandle | null>(null);
  const campusRef = useRef<CampusFieldHandle | null>(null);
  const noteRef = useRef<FieldHandle | null>(null);
  const tagPickerRef = useRef<MorningTagPickerHandle | null>(null);
  const consentRef = useRef<HTMLDivElement | null>(null);
  const busyRef = useRef(false);
  const draftRef = useRef<unknown>(null);
  const redirectIfAuthError = useAuthRedirect();

  useEffect(() => {
    draftRef.current = { nickname, campus, tags, note, showDepartment, showGrade, consent };
  }, [nickname, campus, tags, note, showDepartment, showGrade, consent]);

  useEffect(() => {
    busyRef.current = busy;
  }, [busy]);

  useImperativeHandle(ref, () => ({
    snapshot: () => draftRef.current,
    isBusy: () => busyRef.current,
  }), []);

  const submitLabel = card?.status === '已发布' ? '提交更新审核' : card ? '重新提交报名' : '提交报名';

  const submit = async () => {
    if (busyRef.current) return;
    setErrors(NO_ERRORS);
    setNotice(null);

    const nicknameValue = nickname.trim();
    const noteValue = note.trim();
    const tagValues = [...tags];
    const next: FieldErrors = { ...NO_ERRORS };
    let invalid: keyof FieldErrors | null = null;

    if (!nicknameValue) {
      next.nickname = '请填写昵称';
      invalid = 'nickname';
    }
    if (!campus) {
      next.campus = '请选择校区';
      invalid = invalid ?? 'campus';
    }
    if (!tagValues.length) {
      next.tags = '请至少填写一个兴趣标签';
      invalid = invalid ?? 'tags';
    }
    if (tagValues.some((tag) => tag.length > 5)) {
      next.tags = '单个兴趣标签不能超过 5 字';
      invalid = invalid ?? 'tags';
    }
    if (noteValue.length > MORNING_NOTE_MAX_LENGTH) {
      next.note = '留言不能超过 100 字';
      invalid = invalid ?? 'note';
    }
    setErrors(next);

    if (invalid) {
      if (invalid === 'nickname') {
        shake(nicknameRef.current?.control ?? null);
        nicknameRef.current?.focus();
      } else if (invalid === 'campus') {
        shake(campusRef.current?.control ?? null);
        campusRef.current?.focus();
      } else if (invalid === 'tags') {
        shake(tagPickerRef.current?.searchControl ?? null);
        tagPickerRef.current?.focusSearch();
      } else {
        shake(noteRef.current?.control ?? null);
        noteRef.current?.focus();
      }
      return;
    }

    if (!consent) {
      shake(consentRef.current);
      setNotice({ tone: 'warning', title: '需要确认报名规则', body: '请先勾选自愿报名并接受审核。' });
      return;
    }

    busyRef.current = true;
    setBusy(true);
    try {
      const payload = await submitMorningCard({
        nickname: nicknameValue,
        campus,
        interestTags: tagValues,
        note: noteValue,
        showDepartment,
        showGrade,
        consent: true,
      });
      onSubmitted(payload.card, payload);
    } catch (failure) {
      const error = failure as ErrorLike;
      if (redirectIfAuthError(error)) return;
      if (error?.status === 400 || error?.status === 409 || error?.status === 429) {
        setNotice({ tone: 'warning', title: '报名未提交', body: error.message || '请稍后重试。' });
        return;
      }
      const reported = morningErrorNotice(error, '报名未提交');
      if (reported) setNotice(reported);
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  return (
    <form
      className="morning-form"
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <MorningIdentityPanel profile={profile} />
      <div className="morning-form__grid">
        <Field
          ref={nicknameRef}
          label="昵称"
          name="nickname"
          required
          maxLength={MORNING_NICKNAME_MAX_LENGTH}
          value={nickname}
          placeholder="其他同学在广场上看到的称呼"
          hint="昵称由你填写并公开展示，请不要使用真实姓名。"
          error={errors.nickname}
          onInput={(event) => setNickname(event.target.value)}
        />
        <CampusField ref={campusRef} value={campus} onChange={setCampus} error={errors.campus} hint="选择你主要活动的校区。" />
      </div>
      <div className="flex flex-col gap-1.5" data-field-name="visibility">
        <p className="t-label text-ink-secondary">公开资料范围</p>
        <p className="t-caption t-muted">昵称由你填写；性别固定展示；学院和年级由你决定是否公开。</p>
        <Checkbox
          label={`公开展示学院${profile.department ? `：${profile.department}` : ''}`}
          description={profile.department ? '关闭后，广场卡片和详情页都不会返回你的学院。' : '账号资料尚未填写学院，暂时无法公开展示。'}
          checked={showDepartment}
          disabled={!profile.department}
          onCheckedChange={(checked) => setShowDepartment(checked === true)}
        />
        <Checkbox
          label={`公开展示年级${profile.grade ? `：${profile.grade}` : ''}`}
          description={profile.grade ? '关闭后，广场卡片和详情页都不会返回你的年级。' : '账号资料尚未填写年级，暂时无法公开展示。'}
          checked={showGrade}
          disabled={!profile.grade}
          onCheckedChange={(checked) => setShowGrade(checked === true)}
        />
      </div>
      <MorningTagPicker
        ref={tagPickerRef}
        tags={tags}
        onTagsChange={setTags}
        error={errors.tags}
        onError={(message) => setErrors((previous) => ({ ...previous, tags: message }))}
      />
      <Field
        ref={noteRef}
        label="留言"
        name="note"
        multiline
        rows={4}
        maxLength={MORNING_NOTE_MAX_LENGTH}
        value={note}
        placeholder="写下你希望别人了解的自我介绍、想找的搭子或近期期待。"
        hint="最多 100 字，审核通过后会出现在名片详情页。"
        error={errors.note}
        onInput={(event) => setNote(event.target.value)}
      />
      {/* readOnly Field, not ReadonlyField: the address stays in the tab order. */}
      <Field
        label="通知邮箱"
        name="email"
        value={profile.email || ''}
        readOnly
        hint="使用会员中心已绑定的邮箱；如需修改，请前往会员中心。"
      />
      <Notice tone="info" title="隐私说明">
        个人名片不会展示任何联系方式。好友邀约只通过校园邮箱发送，不会在广场公开。
      </Notice>
      <div ref={consentRef}>
        <Checkbox
          label="我自愿报名，并接受管理员审核"
          description="审核通过后的名片才会进入广场，请遵守友善交流与隐私保护约定。"
          checked={consent}
          onCheckedChange={(checked) => setConsent(checked === true)}
        />
      </div>
      {notice ? (
        <MorningLiveRegion>
          <Notice tone={notice.tone} title={notice.title}>
            {notice.body}
          </Notice>
        </MorningLiveRegion>
      ) : null}
      <div className="morning-form__actions">
        <p className="t-caption t-muted">提交后状态为“待审核”，审核通过后才会进入广场。</p>
        <span className="flex-1" />
        <Button variant="primary" icon={ArrowRightIcon} loading={busy} onClick={submit}>
          {submitLabel}
        </Button>
      </div>
    </form>
  );
});