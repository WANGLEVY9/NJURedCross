'use client';

/**
 * Interest tag picker — port of morning-form.js:134-255.
 *
 * Rules that are load-bearing and kept exactly:
 *   - suggestions: a query does a lowercase substring match over the remembered
 *     library (max 8); idle shows library + presets, lowercase-deduped keeping
 *     the first spelling, max 12; selected tags are always excluded;
 *   - "create" appears only for a non-exact, unselected query, and is disabled
 *     past five characters;
 *   - Enter never submits the form: it adds the exact match, else the raw query
 *     (persisting only when it is new);
 *   - a batch split on ,，、\n aborts as a whole when any part is too long;
 *   - `GET /api/morning/tags` failing is silently ignored, and a failed
 *     `createTag` only warns — neither may block the signup.
 *
 * The two native toasts (标签库暂未同步 / 5 个标签已经填满) are carried by inline
 * Notices in a polite live region: web has no toast primitive yet (§5.0 R2).
 */
import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState, type KeyboardEvent } from 'react';
import { Field, type FieldHandle } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { shellIcon } from '@/components/shell/icons';
import type { ErrorLike } from '@/lib/api';
import { createMorningTag, listMorningTags } from '../_lib/morning-api';
import { MorningLiveRegion } from './morning-bits';
import { MORNING_TAG_LIMIT, MORNING_TAG_MAX_LENGTH, TAG_PRESETS, splitTagInput } from './morning-format';

const PlusIcon = shellIcon('plus');
const CloseIcon = shellIcon('close');

export interface MorningTagPickerHandle {
  focusSearch: () => void;
  searchControl: HTMLElement | null;
}

export interface MorningTagPickerProps {
  tags: string[];
  onTagsChange: (next: string[]) => void;
  error: string | null;
  onError: (message: string | null) => void;
}

export const MorningTagPicker = forwardRef<MorningTagPickerHandle, MorningTagPickerProps>(function MorningTagPicker(
  { tags, onTagsChange, error, onError },
  ref,
) {
  const [query, setQuery] = useState('');
  const [availableTags, setAvailableTags] = useState<string[]>([...TAG_PRESETS]);
  const [libraryTags, setLibraryTags] = useState<string[]>([]);
  const [syncWarning, setSyncWarning] = useState<string | null>(null);
  const [fullInfo, setFullInfo] = useState(false);
  const searchRef = useRef<FieldHandle | null>(null);

  useImperativeHandle(ref, () => ({
    focusSearch() {
      searchRef.current?.focus();
    },
    get searchControl() {
      return searchRef.current?.control ?? null;
    },
  }), []);

  const rememberTag = useCallback((tag: string, custom = false) => {
    setAvailableTags((previous) => (previous.some((item) => item.toLowerCase() === tag.toLowerCase()) ? previous : [...previous, tag]));
    if (custom) setLibraryTags((previous) => [tag, ...previous.filter((item) => item.toLowerCase() !== tag.toLowerCase())]);
  }, []);

  // A missing tag library must never surface as an error: the presets still work.
  useEffect(() => {
    let alive = true;
    listMorningTags()
      .then((payload) => {
        if (!alive) return;
        for (const tag of payload.tags || []) rememberTag(tag, !TAG_PRESETS.includes(tag));
      })
      .catch(() => {
        /* deliberately silent (morning-form.js:255) */
      });
    return () => {
      alive = false;
    };
  }, [rememberTag]);

  const persistTag = async (tag: string) => {
    rememberTag(tag, true);
    try {
      await createMorningTag(tag);
    } catch (failure) {
      setSyncWarning((failure as ErrorLike)?.message || tag);
    }
  };

  const addTags = (raw: string, persist = false) => {
    const parts = splitTagInput(raw);
    const next = [...tags];
    let added = false;
    for (const tag of parts) {
      if (tag.length > MORNING_TAG_MAX_LENGTH) {
        if (added) onTagsChange(next);
        onError('单个兴趣标签不能超过 5 字');
        return;
      }
      if (next.some((item) => item.toLowerCase() === tag.toLowerCase())) continue;
      if (next.length >= MORNING_TAG_LIMIT) {
        if (added) onTagsChange(next);
        setFullInfo(true);
        return;
      }
      next.push(tag);
      added = true;
      rememberTag(tag);
      if (persist) void persistTag(tag);
    }
    if (added) {
      onTagsChange(next);
      onError(null);
      setFullInfo(false);
    }
  };

  const removeTag = (tag: string) => {
    const index = tags.indexOf(tag);
    if (index < 0) return;
    onTagsChange(tags.filter((_, position) => position !== index));
    searchRef.current?.focus();
  };

  const trimmed = query.trim();
  const normalized = trimmed.toLowerCase();
  const selected = new Set(tags.map((tag) => tag.toLowerCase()));
  const matches = trimmed
    ? availableTags.filter((tag) => !selected.has(tag.toLowerCase()) && tag.toLowerCase().includes(normalized)).slice(0, 8)
    : [...libraryTags, ...TAG_PRESETS]
        .filter(
          (tag, index, list) =>
            !selected.has(tag.toLowerCase()) && list.findIndex((item) => item.toLowerCase() === tag.toLowerCase()) === index,
        )
        .slice(0, 12);
  const exact = availableTags.find((tag) => tag.toLowerCase() === normalized);
  const showCreate = Boolean(trimmed) && !exact && !selected.has(normalized);
  const tooLong = trimmed.length > MORNING_TAG_MAX_LENGTH;

  const onSearchKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    if (!trimmed) return;
    addTags(exact || trimmed, !exact);
    setQuery('');
  };

  return (
    <div className="morning-tags-field" data-field-name="interestTags">
      <p className="t-label flex items-center gap-1.5 text-ink-secondary">
        <span>兴趣标签</span>
        <span className="t-caption font-normal text-error">必填</span>
      </p>
      <p className="t-caption t-muted">搜索预设标签，或输入后新建词条。最多 5 个，每个不超过 5 字。</p>
      <div className="morning-tag-picker__selected">
        {tags.length ? (
          tags.map((tag) => (
            <button key={tag} type="button" className="morning-tag-picker__selected-tag" aria-label={`移除 ${tag}`} onClick={() => removeTag(tag)}>
              <span>{tag}</span>
              <CloseIcon className="ico ico--sm" />
            </button>
          ))
        ) : (
          <p className="t-caption t-muted">还没有选择标签</p>
        )}
      </div>
      {/* Enter belongs to the picker, never to the surrounding form. */}
      <div onKeyDown={onSearchKeyDown}>
        <Field
          ref={searchRef}
          label="搜索或新建标签"
          name="tagSearch"
          value={query}
          placeholder="输入兴趣标签，例如摄影、跑步"
          hint="从预设中选择；搜不到时可以新建词条。最多 5 个，每个不超过 5 字。"
          onInput={(event) => setQuery(event.target.value)}
        />
      </div>
      <div className="morning-tag-picker__suggestions">
        {matches.map((tag) => (
          <button
            key={tag}
            type="button"
            className="morning-tag-picker__preset"
            onClick={() => {
              addTags(tag);
              setQuery('');
            }}
          >
            <PlusIcon className="ico ico--sm" />
            <span>{tag}</span>
          </button>
        ))}
        {showCreate ? (
          <button
            type="button"
            className="morning-tag-picker__create"
            disabled={tooLong || undefined}
            onClick={() => {
              addTags(trimmed, true);
              setQuery('');
            }}
          >
            <PlusIcon className="ico ico--sm" />
            <span>{tooLong ? '标签最多 5 个字' : `新建词条：${trimmed}`}</span>
          </button>
        ) : null}
      </div>
      <div className="row-between items-center">
        <span className="t-caption t-muted" aria-live="polite">
          已选择 {tags.length}/{MORNING_TAG_LIMIT}
        </span>
        <p className="t-caption text-error" role="alert" hidden={!error}>
          {error}
        </p>
      </div>
      <MorningLiveRegion>
        {fullInfo ? (
          <Notice tone="info" title="5 个标签已经填满">
            可以移除一个标签后再添加。
          </Notice>
        ) : null}
        {syncWarning ? (
          <Notice tone="warning" title="标签库暂未同步">
            {syncWarning}
          </Notice>
        ) : null}
      </MorningLiveRegion>
    </div>
  );
});