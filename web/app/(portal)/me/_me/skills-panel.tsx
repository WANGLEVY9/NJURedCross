'use client';

/**
 * 我的技能 — port of public/app/portal/pages/me-skills.js, the sub-panel both
 * /me branches mount (me-birthday.js:393 and me-legacy.js:250).
 *
 * Two native quirks are preserved deliberately:
 *  · the dictionaries are the local fallbacks — although the server projects
 *    `names` / `softwares` / `portfolioRequiredFor`, the native panel never reads
 *    them, so the dropdown is always the 8-item list and the grid always 13;
 *  · an empty software selection reports through a warning toast and returns
 *    before the generic invalid check, so the group's error slot never fires.
 */
import { useId, useRef, useState } from 'react';
import { ApiError } from '@/lib/api';
import { shellIcon } from '@/components/shell/icons';
import { useAsyncRegion } from '@/components/ui/async-region';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/controls';
import { ErrorState } from '@/components/ui/error-state';
import { Field } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { SkeletonBlock } from '@/components/ui/skeleton';
import { blessingErrorFeedback, type BlessingFeedbackSink } from '@/components/portal/blessing-letter';
import { loadSkills, submitSkill, type SkillsPayload } from './me-data';

const SendIcon = shellIcon('send');
const StarIcon = shellIcon('star');

const SKILL_NAME_FALLBACK = ['图片处理', '公众号排版', '海报设计', '绘图与二创', '板写与 logo 设计', '动画与 live 2D', '3D建模', '其他'];
const SKILL_SOFTWARE_FALLBACK = ['Procreate', '画世界 pro', '天生会画', 'PS', 'AI', 'Canva', '秀米', 'Tinkercad', 'Blender', '3Dmax', 'AE', 'Live2D Cubism Editor', '其他'];
const SKILL_OTHER = '其他';
const PORTFOLIO_REQUIRED_FOR = '绘图与二创';

const STAR_OPTIONS = [{ value: '', label: '（自评星级）' }, ...[1, 2, 3, 4, 5].map((n) => ({ value: String(n), label: `${n} 星` }))];

interface SkillErrors {
  name?: string;
  nameOther?: string;
  stars?: string;
  desc?: string;
  proof?: string;
}

export function SkillsPanel({ push }: { push: BlessingFeedbackSink }) {
  const region = useAsyncRegion<SkillsPayload>({ load: loadSkills });
  const { data, error, refreshError, loading, loaded, reload } = region;
  const softwareLabelId = useId();

  const [name, setName] = useState('');
  const [nameOther, setNameOther] = useState('');
  const [stars, setStars] = useState('');
  const [picked, setPicked] = useState<string[]>([]);
  const [softwareOther, setSoftwareOther] = useState('');
  const [desc, setDesc] = useState('');
  const [proof, setProof] = useState('');
  const [errors, setErrors] = useState<SkillErrors>({});
  const [submitting, setSubmitting] = useState(false);
  const busyRef = useRef(false);

  const otherChecked = picked.includes(SKILL_OTHER);
  const portfolioRequired = name === PORTFOLIO_REQUIRED_FOR;

  const toggleSoftware = (software: string, checked: boolean) => {
    setPicked((previous) => (checked ? [...previous, software] : previous.filter((item) => item !== software)));
  };

  const collectSoftwares = (): string[] => {
    const list = picked.filter((item) => item !== SKILL_OTHER);
    if (otherChecked && softwareOther.trim()) list.push(softwareOther.trim());
    return list;
  };

  const reset = () => {
    setName('');
    setNameOther('');
    setStars('');
    setPicked([]);
    setSoftwareOther('');
    setDesc('');
    setProof('');
    setErrors({});
  };

  const submit = async () => {
    if (busyRef.current) return;
    const softwares = collectSoftwares();
    const next: SkillErrors = {};
    if (!name) next.name = '请选择技能名称';
    if (name === SKILL_OTHER && !nameOther.trim()) next.nameOther = '选择「其他」时请填写技能名称';
    if (desc.trim().length < 10) next.desc = '技能说明至少 10 个字';
    if (!stars) next.stars = '请选择自评星级';
    if (portfolioRequired && !proof.trim()) next.proof = '技能为「绘图与二创」时，往期作品链接必填';
    setErrors(next);
    if (!softwares.length) {
      push({ tone: 'warning', title: '请至少选择一项常用软件', message: '技能需要标注你常用的工具，方便任务匹配。' });
      return;
    }
    if (Object.keys(next).length) return;

    busyRef.current = true;
    setSubmitting(true);
    try {
      const payload = await submitSkill({
        name,
        nameOther: name === SKILL_OTHER ? nameOther.trim() : '',
        softwares,
        description: desc.trim(),
        selfStars: Number(stars) || 0,
        proof: proof.trim(),
      });
      push({ tone: 'success', title: '已提交技能', message: payload.message || '等待管理员审核' });
      reset();
      await reload();
    } catch (failure) {
      if (failure instanceof ApiError) push({ tone: 'warning', title: '提交未成功', message: failure.message });
      else {
        const feedback = blessingErrorFeedback(failure, '技能提交失败');
        if (feedback) push(feedback);
      }
    } finally {
      busyRef.current = false;
      setSubmitting(false);
    }
  };

  const skills = data?.skills ?? [];

  return (
    <section id="member-skills" className="stack-4 member-anchor">
      <h2 className="t-h2">我的技能</h2>
      <p className="t-prose">提交你的技能与经验，管理员审核后会写入技能星级；星级会用在「任务申领」里，方便发布人找到合适的人。</p>
      {loading && !loaded ? <SkeletonBlock className="h-40" /> : null}
      {error ? <Notice tone="info">技能信息暂时无法加载。</Notice> : null}
      {data ? (
        /* Desktop: the submission form and the reviewed-skill ledger sit side by
           side (me.css .member-skills-cols); below 1240px they stack. */
        <div className="member-skills-cols">
          <div className="stack-4 member-skills__form">
            <div className="row-3 row-wrap">
              <span className="t-caption t-faint">我的技能星级：</span>
              <Badge tone={data.stars ? 'accent' : 'neutral'} icon={StarIcon}>
                {data.stars ? `${data.stars} 星` : '尚未获得星级'}
              </Badge>
            </div>
            <p className="t-caption t-faint">
              技能名称请从下拉中选择，并标注常用软件；技能说明为必填。管理员审核通过后，星级会写入账号，并用于任务申领时的匹配参考。
            </p>
            <form
              className="stack-4"
              onSubmit={(event) => {
                event.preventDefault();
                void submit();
              }}
            >
              <div className="me-skill-cols">
                <Field
                  label="技能名称"
                  name="skill-name"
                  required
                  options={[{ value: '', label: '（选择技能名称）' }, ...SKILL_NAME_FALLBACK]}
                  value={name}
                  error={errors.name ?? null}
                  hint="从下拉中选择；若都不合适，选「其他」并手填。"
                  onInput={(event) => setName(event.target.value)}
                />
                <Field
                  label="自评星级"
                  name="skill-stars"
                  required
                  options={STAR_OPTIONS}
                  value={stars}
                  error={errors.stars ?? null}
                  onInput={(event) => setStars(event.target.value)}
                />
              </div>
              {name === SKILL_OTHER ? (
                <Field
                  label="技能名称（其他）"
                  name="skill-name-other"
                  maxLength={30}
                  required
                  placeholder="请填写技能名称，如：视频剪辑"
                  value={nameOther}
                  error={errors.nameOther ?? null}
                  onInput={(event) => setNameOther(event.target.value)}
                />
              ) : null}
              <div className="flex flex-col gap-1.5" role="group" aria-labelledby={softwareLabelId}>
                <span id={softwareLabelId} className="t-label flex items-center gap-1.5 text-ink-secondary">
                  <span>常用软件（可多选）</span>
                  <span className="text-caption font-normal text-error">必填</span>
                </span>
                <div className="me-skill-sw">
                  {SKILL_SOFTWARE_FALLBACK.map((software) => (
                    <Checkbox
                      key={software}
                      name={`skill-sw-${software}`}
                      label={software}
                      checked={picked.includes(software)}
                      onCheckedChange={(checked) => toggleSoftware(software, checked === true)}
                    />
                  ))}
                </div>
                {otherChecked ? (
                  <Field
                    label="其他软件"
                    name="skill-software-other"
                    maxLength={40}
                    placeholder="请填写软件名称，如：Figma"
                    value={softwareOther}
                    onInput={(event) => setSoftwareOther(event.target.value)}
                  />
                ) : null}
                <p className="t-caption t-muted">至少选择一项；选「其他」时请手填软件名称。</p>
              </div>
              <Field
                label="技能说明（必填）"
                name="skill-desc"
                multiline
                rows={3}
                maxLength={300}
                required
                placeholder="说明你的经验与可承担的任务，如「拍摄过 10 场校级活动并独立完成后期」"
                value={desc}
                error={errors.desc ?? null}
                onInput={(event) => setDesc(event.target.value)}
              />
              <Field
                label="往期作品链接"
                name="skill-proof"
                placeholder="作品集 / 往期推文链接"
                required={portfolioRequired}
                hint={portfolioRequired ? '选择「绘图与二创」时必填：请附上往期作品链接。' : '可选：作品集或往期推文链接。'}
                value={proof}
                error={errors.proof ?? null}
                onInput={(event) => setProof(event.target.value)}
              />
              <div className="row-3">
                <Button type="submit" variant="primary" icon={SendIcon} loading={submitting}>提交技能</Button>
              </div>
            </form>
          </div>
          <div className="stack-3 member-skills__list">
            <p className="t-label">已提交的技能</p>
            {skills.length ? (
              skills.map((skill, index) => (
                <div className="stack-2 member-skills__item" key={skill.id || index}>
                  <div className="row-3 row-wrap">
                    <span className="t-body">{skill.name}</span>
                    <Badge tone="neutral" icon={StarIcon}>{`${skill.selfStars ?? 0} 星`}</Badge>
                    <Badge
                      className="ml-auto"
                      tone={skill.status === '已通过' ? 'success' : skill.status === '已驳回' ? 'error' : 'warning'}
                    >
                      {skill.status}
                    </Badge>
                  </div>
                  {skill.softwares?.length ? (
                    <p className="t-caption t-secondary">{`常用软件：${skill.softwares.join('、')}`}</p>
                  ) : null}
                  <p className="t-caption t-secondary">{skill.description || '（无说明）'}</p>
                  {skill.reviewNote ? <p className="t-caption t-faint">{`审核意见：${skill.reviewNote}`}</p> : null}
                </div>
              ))
            ) : (
              <Notice tone="neutral">还没有提交过技能。填好上面的表单即可提交，等待管理员审核。</Notice>
            )}
          </div>
        </div>
      ) : null}
      {refreshError ? <ErrorState title="技能信息暂时无法加载" error={refreshError} onRetry={() => void reload()} /> : null}
    </section>
  );
}