'use client';

/**
 * 美编登记（文字稿件初审「含美编招募」）—— outreach.js:443-556。
 *
 * 制度把招募放在初审，但系统原先没有登记口，导致终审写不进「新媒体审核表」的
 * 美编姓名/学号。这里让初审当场从名册检索并指定唯一一人。
 *
 * 两条中文提示必须逐字一致，因此**只**从 `@njuredcross/shared/member-lookup`
 * 取 `memberLookupHint` / `memberCards`（纯函数，已核实无 DOM 依赖），不在这里
 * 复制文案。候选卡片轨道是 DOM 部分，原生 member-picker.js:78-138 的 React 等价物。
 */
import { useCallback, useRef, useState, type RefObject } from 'react';
import { AlertCircle, Check, Search, X } from 'lucide-react';
import { memberCards, memberLookupHint, type MemberCard } from '@njuredcross/shared/member-lookup';
import { Button } from '@/components/ui/button';
import { Field, ReadonlyField, type FieldHandle } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { outreachApi } from '../api';
import type { ManualEditor, MemberRow } from '../model';

export function EditorSlot({
  isInitial,
  editor,
  onEditor,
  slotRef,
}: {
  isInitial: boolean;
  editor: ManualEditor | null;
  onEditor: (next: ManualEditor | null) => void;
  slotRef?: RefObject<HTMLDivElement | null>;
}) {
  const queryRef = useRef<FieldHandle | null>(null);
  const [searching, setSearching] = useState(false);
  const [cards, setCards] = useState<MemberCard[] | null>(null);
  const [lastQuery, setLastQuery] = useState('');
  const [hint, setHint] = useState<{ title: string; text: string } | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [truncated, setTruncated] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);

  const search = useCallback(async () => {
    const query = (queryRef.current?.control?.value ?? '').trim();
    queryRef.current?.setError(null);
    setCards(null);
    setHint(null);
    setFailure(null);
    setTruncated(false);
    setPicked(null);
    if (!query) {
      queryRef.current?.setError('请输入姓名或学号');
      return;
    }
    setLastQuery(query);
    onEditor(null);
    setSearching(true);
    try {
      const payload = await outreachApi.members(query);
      const members: MemberRow[] = Array.isArray(payload?.members) ? payload.members : [];
      // 名册查无此人 ⇒ 明确说「未注册」；残缺学号 ⇒「学号还没填完整」。
      const lookup = memberLookupHint(query, payload);
      if (lookup) {
        setHint({ title: lookup.title, text: lookup.text });
        return;
      }
      if (members.length === 1) {
        const only = members[0];
        onEditor({ name: only.name, studentId: only.studentId, faculty: only.faculty || '', email: only.email || '' });
        return;
      }
      setCards(memberCards(members));
      setTruncated(Boolean(payload?.truncated));
    } catch (error) {
      setFailure((error as Error)?.message || '名册检索失败，请稍后重试。');
    } finally {
      setSearching(false);
    }
  }, [onEditor]);

  if (!isInitial) {
    return (
      <div className="stack-3" ref={slotRef}>
        <p className="t-label">美编（初审登记）</p>
        <ReadonlyField
          name="manualEditor"
          value={
            editor?.name
              ? `${editor.name} · ${editor.studentId || '学号未登记'}${editor.faculty ? ` · ${editor.faculty}` : ''}`
              : '初审时未登记——终审建行会缺美编姓名/学号，请退回让对接人补登记。'
          }
        />
      </div>
    );
  }

  return (
    <div
      className="stack-3"
      ref={slotRef}
      onKeyDown={(event) => {
        if (event.key !== 'Enter') return;
        event.preventDefault();
        void search();
      }}
    >
      <Field
        ref={queryRef}
        label="美编登记（初审含美编招募）"
        name="editorQuery"
        placeholder="输入姓名或学号，如 汤艺暄 / 251880248"
        hint="按姓名或学号在名册中精确匹配；同名会列出候选人，按学号选人。名册查不到即「未注册」，需先补录名册。"
      />
      <div className="row-wrap row-2">
        <Button variant="secondary" size="sm" icon={Search} loading={searching} onClick={() => void search()}>
          查找成员
        </Button>
        <Button
          variant="ghost"
          size="sm"
          icon={X}
          onClick={() => {
            if (queryRef.current?.control) queryRef.current.control.value = '';
            queryRef.current?.setError(null);
            onEditor(null);
            setCards(null);
            setHint(null);
            setFailure(null);
            setTruncated(false);
            setPicked(null);
          }}
        >
          清除
        </Button>
      </div>

      {searching ? <p className="t-caption t-faint">检索中…</p> : null}
      {hint ? (
        <Notice tone="warning" title={hint.title} icon={AlertCircle}>
          {hint.text}
        </Notice>
      ) : null}
      {failure ? <Notice tone="warning">{failure}</Notice> : null}

      {cards?.length ? (
        <div className="member-pick">
          <p className="t-caption member-pick__lead">
            {lastQuery
              ? `「${lastQuery}」匹配到 ${cards.length} 人，左右滑动卡片，按学号选中本人：`
              : `匹配到 ${cards.length} 人，左右滑动卡片，按学号选中本人：`}
          </p>
          <div className="member-pick__track" role="group" aria-label="美编候选人">
            {cards.map((card) => (
              <button
                type="button"
                className="member-pick__card"
                key={card.studentId}
                data-student-id={card.studentId}
                aria-pressed={picked === card.studentId}
                aria-label={`选择${card.label}`}
                onClick={() => {
                  setPicked(card.studentId);
                  onEditor({ name: card.name, studentId: card.studentId, faculty: card.faculty, email: card.email });
                }}
              >
                <span className="member-pick__name">
                  {card.name}
                  {card.sameName > 1 ? <span className="member-pick__badge">{`同名 ${card.sameName} 人`}</span> : null}
                </span>
                <span className="member-pick__meta">{`学号 ${card.studentId}`}</span>
                {card.faculty ? <span className="member-pick__meta">{card.faculty}</span> : null}
              </button>
            ))}
          </div>
          <p className="t-caption t-faint member-pick__swipe">卡片可左右滑动；也能直接填学号检索唯一人选。</p>
        </div>
      ) : null}
      {truncated && cards?.length ? (
        <p className="t-caption t-faint">{`结果较多，只显示前 ${cards.length} 条；直接填完整学号可一步定位。`}</p>
      ) : null}

      {editor?.name ? (
        <Notice tone="success" icon={Check}>
          {`已选美编：${editor.name} · ${editor.studentId}${editor.faculty ? ` · ${editor.faculty}` : ''}`}
        </Notice>
      ) : null}
    </div>
  );
}