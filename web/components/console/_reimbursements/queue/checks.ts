'use client';

import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { analysisPages, invoicePages } from '@njuredcross/shared/reimbursement-files';
import { reimbursementsApi } from '../api';
import type { CheckState, PageAnalysis, QueueBundle } from './model';

type Analyze = (bundleId: string, page: number) => Promise<Record<string, unknown>>;

interface Job {
  id: string;
  pages: number[];
  invoicePageCount: number;
  pageCount: number;
  results: Map<number, PageAnalysis>;
  errors: Map<number, string>;
  runningPage: number | null;
  snapshot: CheckState;
}

export interface InvoiceChecks {
  ensure: (bundle: QueueBundle) => CheckState | null;
  get: (id: string) => CheckState | null;
  subscribe: (listener: (id: string, state: CheckState) => void) => () => void;
  dispose: () => void;
}

/** invoice-checks.js — one serial queue; supporting PDFs stay in the continuous preview. */
export function createInvoiceChecks(analyze: Analyze, { includeSupporting = false } = {}): InvoiceChecks {
  const jobs = new Map<string, Job>();
  const listeners = new Set<(id: string, state: CheckState) => void>();
  let active = false;
  let disposed = false;

  // Snapshots are cached per job: useSyncExternalStore requires a stable
  // reference between notifications, and a fresh object per read would loop.
  function publish(job: Job): CheckState {
    job.snapshot = {
      analyses: [...job.results.values()].sort((a, b) => a.page - b.page),
      errors: [...job.errors].map(([page, message]) => ({ page, message })),
      pageCount: job.pageCount,
      invoicePageCount: job.invoicePageCount,
      runningPage: job.runningPage,
      complete: job.results.size + job.errors.size === job.pageCount,
    };
    for (const listener of [...listeners]) listener(job.id, job.snapshot);
    return job.snapshot;
  }

  async function pump(): Promise<void> {
    if (active || disposed) return;
    active = true;
    try {
      for (;;) {
        if (disposed) break;
        const job = [...jobs.values()].find((entry) => entry.results.size + entry.errors.size < entry.pageCount);
        if (!job) break;
        const page = job.pages.find((number) => !job.results.has(number) && !job.errors.has(number));
        if (page === undefined) break;
        job.runningPage = page;
        publish(job);
        try {
          const result = await analyze(job.id, page);
          job.results.set(page, result.analysis as PageAnalysis);
        } catch (error) {
          const failure = error as { message?: string; status?: number };
          job.errors.set(page, failure.message || '检查未完成，请人工核对');
          if (failure.status === 401 || failure.status === 403) {
            for (const pending of jobs.values()) {
              for (const number of pending.pages) {
                if (!pending.results.has(number)) pending.errors.set(number, failure.message || '检查未完成，请人工核对');
              }
            }
          }
        }
        job.runningPage = null;
        if (!disposed) publish(job);
      }
    } finally {
      active = false;
    }
  }

  return {
    ensure(bundle) {
      if (disposed) return null;
      let job = jobs.get(bundle.id);
      if (!job) {
        const pages = analysisPages(bundle, { includeSupporting });
        job = {
          id: bundle.id,
          pages,
          invoicePageCount: invoicePages(bundle).length,
          pageCount: pages.length,
          results: new Map(),
          errors: new Map(),
          runningPage: null,
          snapshot: { analyses: [], errors: [], pageCount: pages.length, invoicePageCount: 0, runningPage: null, complete: false },
        };
        jobs.set(bundle.id, job);
      }
      for (const result of bundle.analyses || []) {
        if (job.pages.includes(result.page)) {
          job.results.set(result.page, result);
          job.errors.delete(result.page);
        }
      }
      const state = publish(job);
      queueMicrotask(() => void pump());
      return state;
    },
    get(id) {
      return jobs.get(id)?.snapshot ?? null;
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    dispose() {
      disposed = true;
      listeners.clear();
    },
  };
}

/** The queue owns one serial checker; StrictMode remounts must build a fresh one. */
export function useInvoiceChecks(): InvoiceChecks | null {
  const [checks, setChecks] = useState<InvoiceChecks | null>(null);
  useEffect(() => {
    const instance = createInvoiceChecks(reimbursementsApi.analyze, { includeSupporting: true });
    setChecks(instance);
    return () => {
      instance.dispose();
      setChecks(null);
    };
  }, []);
  return checks;
}

export function useCheckState(checks: InvoiceChecks | null, id: string | undefined): CheckState | null {
  const subscribe = useCallback(
    (onChange: () => void) => {
      if (!checks || !id) return () => {};
      return checks.subscribe((changed) => {
        if (changed === id) onChange();
      });
    },
    [checks, id],
  );
  const snapshot = useCallback(() => (checks && id ? checks.get(id) : null), [checks, id]);
  return useSyncExternalStore(subscribe, snapshot, () => null);
}