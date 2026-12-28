'use client';

/**
 * join-drawer.tsx — birthday「加入项目」抽屉（C 切片独占）。
 *
 * 逐字移植 `public/app/console/pages/community-birthday.js:443-552`：与公众端
 * `/api/public/warmth/interest` **同一套模型**（P1），不是 legacy 的 consent 模型（W9）。
 * 生日祝福 = 历法 + 月/日 + 校区（加入即生效）；早安晚安只保留入口，选它即离开本抽屉
 * 去 `?program=morning`（派发器短路到 legacy 分支）。
 *
 * 冻结契约与有意偏离：
 *  - useDrawerDraft 装在 effect（绝不 useMemo）；成功只 markSaved()，绝不 release()（R3/D5）；
 *    成功分支先落 busy 再 close()（overlay/draft.ts:70 在 isBusy() 时拒绝关闭）。
 *  - `bindBirthdayMonthDay` 是 DOM 驱动、共享层不转发 → 受控 state + birthdayDayOptions
 *    重算日选项（D7）：阳历 2 月 29 天、阴历恒 30 天，换月/换历法尽量保留原日。
 *    原生此处 traditional=false，所以月/日文案是「N 月」「N 日」，不是农历汉字。
 *  - D4：必填空值就地报错阻断（原生只 gate consent，空校区交服务端 400）；服务端仍是权威。
 *  - 原生把同一个 campusField 节点 append 进两个 block（DOM 会把它移进 morningBlock，
 *    生日块因此看不到校区选择器）；React 按 block 各渲染一份，两条模型都能选校区。
 *  - 窄屏换 Sheet（useMediaQuery），flash 走 notifyCommunity 中继（抽屉体在 FlashProvider 外）。
 */
import { useCallback, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  BIRTHDAY_CALENDAR_HINT,
  BIRTHDAY_CALENDAR_OPTIONS,
  BIRTHDAY_CAMPUS_CHOICES,
  BIRTHDAY_MONTH_OPTIONS,
  birthdayDayOptions,
} from '@njuredcross/shared/warmth-options';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/controls';
import { Field, type FieldHandle } from '@/components/ui/field';
import { Segmented } from '@/components/ui/segmented';
import { Drawer, Sheet, useDrawerDraft, type OverlayController } from '@/components/ui/overlay';
import { useMediaQuery } from '@/components/console/use-media';
import { isConsoleMigrated } from '@/components/console/routes';
import { CONSOLE_ICONS, FALLBACK_ICON } from '@/components/console/icons';
import { shake } from '@/lib/motion';
import { leaveTo } from '@/lib/navigation';
import { timeBrowserPhase } from '@/lib/telemetry';
import { submitWarmthInterest } from '../community-api';
import { communityFailure, notifyCommunity } from '../community-bits';

const CheckIcon = CONSOLE_ICONS.check ?? FALLBACK_ICON;

const CALENDAR_OPTIONS = [...BIRTHDAY_CALENDAR_OPTIONS];
const MONTH_OPTIONS = [...BIRTHDAY_MONTH_OPTIONS];
const CAMPUS_OPTIONS = [...BIRTHDAY_CAMPUS_CHOICES];

type JoinProgram = 'birthday' | 'morning';
type JoinFrequency = 'weekly' | 'once';

/** warmth-options.js:68 —— 保留原日，超出该月天数则夹到最后一天。 */
function clampDay(previous: string, month: string, calendar: string): string {
  return String(Math.min(Number(previous) || 1, birthdayDayOptions(month, calendar, false).length)).padStart(2, '0');
}

function shakeField(handle: FieldHandle | null): void {
  const node = handle?.control?.closest('[data-slot="field"]');
  shake(node instanceof HTMLElement ? node : (handle?.control ?? null));
}

export interface JoinDrawerProps {
  /** 写成功后：region.reload() + scheduleTodos()。 */
  onDone: () => void;
  onOpenChange: (open: boolean) => void;
}

export function JoinDrawer({ onDone, onOpenChange }: JoinDrawerProps) {
  const router = useRouter();
  const narrow = useMediaQuery('(max-width: 720px)');
  const Surface = narrow ? Sheet : Drawer;
  const [program, setProgram] = useState<JoinProgram>('birthday');
  const [frequency, setFrequency] = useState<JoinFrequency>('weekly');
  const [calendar, setCalendar] = useState('solar');
  const [month, setMonth] = useState('01');
  const [day, setDay] = useState('01');
  const [campus, setCampus] = useState('');
  const [nickname, setNickname] = useState('');
  const [note, setNote] = useState('');
  const [consent, setConsent] = useState(false);
  const [campusError, setCampusError] = useState<string | null>(null);
  const [nicknameError, setNicknameError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [controller, setController] = useState<OverlayController | null>(null);
  const campusRef = useRef<FieldHandle | null>(null);
  const nicknameRef = useRef<FieldHandle | null>(null);
  const consentRef = useRef<HTMLDivElement | null>(null);

  // consent 是 Radix button、program/frequency 是 Segmented，fieldSnapshot 抓不到，
  // 所以进 readExtraState，保证脏草稿守卫完整（同 legacy JoinDrawer 先例）。
  const guard = useDrawerDraft(controller, {
    readExtraState: () => ({ program, frequency, consent }),
    isBusy: () => busyRef.current,
  });

  const close = useCallback(() => {
    if (controller) void controller.close();
    else onOpenChange(false);
  }, [controller, onOpenChange]);

  /** 原生 programControl.onChange 的 morning 分支：控制值回落 birthday，然后离开本分支。 */
  const chooseProgram = useCallback(
    async (value: string) => {
      if (value !== 'morning') {
        setProgram(value as JoinProgram);
        return;
      }
      const closed = controller ? await controller.close() : true;
      if (!closed) return;
      if (!controller) onOpenChange(false);
      const href = '/console/community?program=morning';
      void timeBrowserPhase(href, 'navigation', () => {
        if (isConsoleMigrated(href)) router.push(href);
        else leaveTo(href);
      });
    },
    [controller, onOpenChange, router],
  );

  const dayOptions = birthdayDayOptions(month, calendar, false);

  const changeMonth = useCallback(
    (next: string) => {
      setMonth(next);
      setDay((previous) => clampDay(previous, next, calendar));
    },
    [calendar],
  );

  const changeCalendar = useCallback(
    (next: string) => {
      setCalendar(next);
      setDay((previous) => clampDay(previous, month, next));
    },
    [month],
  );

  const submit = useCallback(async () => {
    if (busyRef.current) return;
    if (!consent) {
      shake(consentRef.current);
      notifyCommunity({ tone: 'warning', title: '需要明确同意', message: '请先确认自愿参加与随时退出的规则。' });
      return;
    }
    // D4：必填字段客户端阻断（服务端仍是每次读写的权威）。
    if (!campus) {
      setCampusError('请选择校区');
      shakeField(campusRef.current);
      campusRef.current?.focus();
      return;
    }
    if (program === 'morning' && !nickname.trim()) {
      setNicknameError('请填写显示昵称');
      shakeField(nicknameRef.current);
      nicknameRef.current?.focus();
      return;
    }
    const body =
      program === 'birthday'
        ? { program, birthdayCalendar: calendar, birthdayMonthDay: `${month}-${day}`, campus, consent: true }
        : { program, nickname: nickname.trim(), frequency, campus, note: note.trim(), consent: true };
    busyRef.current = true;
    setBusy(true);
    try {
      const payload = await submitWarmthInterest(body);
      guard?.markSaved();
      notifyCommunity({
        tone: 'success',
        title: program === 'birthday' ? '已加入生日祝福计划' : '已提交参加意愿',
        message: payload.message,
      });
      // 守卫在 isBusy() 为真时直接拒绝关闭，所以必须先落 busy 再 close()。
      busyRef.current = false;
      setBusy(false);
      onDone();
      close();
    } catch (error) {
      notifyCommunity(communityFailure(error, '未能记录参加意愿'));
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }, [consent, campus, program, nickname, calendar, month, day, frequency, note, guard, onDone, close]);

  const campusField = (
    <Field
      ref={campusRef}
      label="校区"
      name="campus"
      required
      options={CAMPUS_OPTIONS}
      value={campus}
      error={campusError}
      onInput={(event) => {
        setCampus(event.target.value);
        if (event.target.value) setCampusError(null);
      }}
    />
  );

  return (
    <Surface
      open
      eyebrow="温暖连接 · 管理员试点"
      title="加入项目"
      description="与公众端使用同一套登记逻辑。"
      width={460}
      onController={setController}
      onOpenChange={onOpenChange}
      footer={
        <>
          <span className="flex-1" />
          <Button variant="ghost" onClick={close} disabled={busy}>取消</Button>
          <Button variant="primary" icon={CheckIcon} loading={busy} onClick={() => void submit()}>记录参加意愿</Button>
        </>
      }
    >
      <div className="stack-4">
        <div className="flex flex-col gap-1.5" data-slot="field">
          <p className="t-label text-ink-secondary">项目</p>
          <Segmented
            items={[
              { value: 'birthday', label: '生日祝福' },
              { value: 'morning', label: '早安晚安' },
            ]}
            value={program}
            ariaLabel="项目"
            role="radiogroup"
            onChange={(value) => void chooseProgram(value)}
          />
        </div>

        {program === 'birthday' ? (
          <div className="stack-3">
            <Field
              label="生日历法"
              name="birthdayCalendar"
              options={CALENDAR_OPTIONS}
              hint={BIRTHDAY_CALENDAR_HINT}
              value={calendar}
              onInput={(event) => changeCalendar(event.target.value)}
            />
            <div className="grid grid-cols-2 gap-3">
              <Field
                label="生日（月）"
                name="birthdayMonth"
                required
                options={MONTH_OPTIONS}
                value={month}
                onInput={(event) => changeMonth(event.target.value)}
              />
              <Field
                label="生日（日）"
                name="birthdayDay"
                required
                options={dayOptions}
                value={day}
                onInput={(event) => setDay(event.target.value)}
              />
            </div>
            {campusField}
          </div>
        ) : (
          <div className="stack-3">
            <Field
              ref={nicknameRef}
              label="显示昵称"
              name="nickname"
              required
              placeholder="其他参与者会看到这个称呼"
              value={nickname}
              error={nicknameError}
              onInput={(event) => {
                setNickname(event.target.value);
                if (event.target.value.trim()) setNicknameError(null);
              }}
            />
            <div className="flex flex-col gap-1.5" data-slot="field">
              <p className="t-label text-ink-secondary">接收频率</p>
              <Segmented
                items={[
                  { value: 'weekly', label: '按周期接收' },
                  { value: 'once', label: '只参加一次' },
                ]}
                value={frequency}
                ariaLabel="接收频率"
                role="radiogroup"
                onChange={(value) => setFrequency(value as JoinFrequency)}
              />
            </div>
            {campusField}
            <Field
              label="可联系时段与兴趣标签"
              name="note"
              multiline
              rows={2}
              maxLength={300}
              placeholder="例如：晚上 9 点后有空；喜欢跑步、摄影"
              value={note}
              onInput={(event) => setNote(event.target.value)}
            />
          </div>
        )}

        <div ref={consentRef}>
          <Checkbox
            name="consent"
            label="我自愿参加，并确认可以随时退出"
            description="生日祝福加入后即时生效；早安晚安正在开发中。"
            checked={consent}
            onCheckedChange={(value) => setConsent(value === true)}
          />
        </div>
      </div>
    </Surface>
  );
}