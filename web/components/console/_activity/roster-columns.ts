'use client';

/**
 * 名单栏目显示偏好 —— 原生 `console/roster-columns.js`（17 行）。
 *
 * 偏好只影响当前账号的显示，绝不改数据或权限；localStorage 不可用时退化为
 * 会话内偏好（原生同款 try/catch）。 storage key 逐字保留
 * `roster-columns:v1:<actor>:<key>`，与原生共享同一份已保存偏好。
 *
 * 原生 `apply(table)` 从 DOM 里数「实际渲染出来的栏目」；React 侧表头始终渲染
 * 全部 `columns`，所以 present === columns，「至少保留一栏」的判定收敛成
 * 「不能把最后一栏也藏掉」。
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { getSessionState } from '@/lib/api';

export const ROSTER_COLUMN_PICKER_LABEL = '显示栏目';
export const ROSTER_COLUMN_RESET_LABEL = '恢复默认栏目';
export const ROSTER_COLUMN_HINT = '至少保留一栏；仅调整当前账号的显示。';

export interface RosterColumnsOptions {
  columns: readonly string[];
  key: string;
  defaultHidden?: readonly string[];
}

export interface RosterColumns {
  hidden: ReadonlySet<string>;
  /** 按 `columns` 原序过滤，供表头与单元格共用同一份判定。 */
  visible: string[];
  defaults: string[];
  storageKey: string;
  isVisible: (name: string) => boolean;
  /** next=false 表示隐藏；隐藏最后一栏会被拒绝（原生 :14 的 checked 回填）。 */
  toggle: (name: string, next: boolean) => void;
  reset: () => void;
}

export function rosterColumnStorageKey(key: string): string {
  const user = getSessionState().user;
  const actor = String(user?.accountId || user?.username || 'local');
  return `roster-columns:v1:${actor}:${key}`;
}

function readSaved(storageKey: string, columns: readonly string[]): Set<string> | null {
  try {
    const saved: unknown = JSON.parse(window.localStorage.getItem(storageKey) ?? 'null');
    if (!Array.isArray(saved)) return null;
    return new Set(saved.filter((name): name is string => typeof name === 'string' && columns.includes(name)));
  } catch {
    return null;
  }
}

export function useRosterColumns({ columns, key, defaultHidden = [] }: RosterColumnsOptions): RosterColumns {
  const defaults = defaultHidden.filter((name) => columns.includes(name));
  const storageKey = rosterColumnStorageKey(key);
  const [hidden, setHidden] = useState<ReadonlySet<string>>(() => new Set(defaults));

  // SSR 首屏没有 localStorage；挂载后再读，避免水合不一致（照 useMediaQuery 口径）。
  const latest = useRef({ columns, defaults });
  useEffect(() => {
    latest.current = { columns, defaults };
  });

  useEffect(() => {
    const { columns: names } = latest.current;
    const saved = readSaved(storageKey, names);
    if (!saved) return;
    // 原生 :11 ——  saved 覆盖了全部栏目时整份作废，而不是只放开第一栏。
    setHidden(saved.size >= names.length ? new Set() : saved);
  }, [storageKey]);

  const persist = useCallback((next: ReadonlySet<string>) => {
    try {
      window.localStorage.setItem(storageKey, JSON.stringify([...next]));
    } catch {
      /* 存储不可用时偏好仍在本会话内生效。 */
    }
  }, [storageKey]);

  const isVisible = useCallback((name: string) => !hidden.has(name), [hidden]);

  const toggle = useCallback(
    (name: string, next: boolean) => {
      const names = latest.current.columns;
      if (!next && names.every((value) => value === name || hidden.has(value))) return;
      const updated = new Set(hidden);
      if (next) updated.delete(name);
      else updated.add(name);
      setHidden(updated);
      persist(updated);
    },
    [hidden, persist],
  );

  const reset = useCallback(() => {
    const updated = new Set(latest.current.defaults);
    setHidden(updated);
    persist(updated);
  }, [persist]);

  return {
    hidden,
    visible: columns.filter((name) => !hidden.has(name)),
    defaults,
    storageKey,
    isVisible,
    toggle,
    reset,
  };
}