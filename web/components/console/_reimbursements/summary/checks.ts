'use client';

/**
 * The summary screen owns one serial invoice checker, built from the shared
 * forward. The shared get(id) returns a fresh snapshot per call, which would
 * loop useSyncExternalStore inside BundleDetails; this adapter caches the last
 * published snapshot per bundle so reads stay reference-stable between
 * notifications, matching the queue-local InvoiceChecks contract.
 */
import { useEffect, useState } from 'react';
import { createInvoiceChecks } from '@njuredcross/shared/invoice-checks';
import { reimbursementsApi } from '../api';
import type { InvoiceChecks } from '../queue/checks';
import type { CheckState, QueueBundle } from '../queue/model';

export function createSummaryChecks(): InvoiceChecks {
  const inner = createInvoiceChecks(reimbursementsApi.analyze, { includeSupporting: true });
  const cache = new Map<string, CheckState>();
  return {
    ensure(bundle: QueueBundle) {
      const state = inner.ensure(bundle);
      if (!state) return null;
      cache.set(bundle.id, state);
      return state;
    },
    get(id) {
      return cache.get(id) ?? null;
    },
    subscribe(listener) {
      return inner.subscribe((id, state) => {
        cache.set(id, state);
        listener(id, state);
      });
    },
    dispose() {
      inner.dispose();
      cache.clear();
    },
  };
}

/** StrictMode remounts build a fresh checker; the old one is disposed. */
export function useSummaryChecks(): InvoiceChecks | null {
  const [checks, setChecks] = useState<InvoiceChecks | null>(null);
  useEffect(() => {
    const instance = createSummaryChecks();
    setChecks(instance);
    return () => {
      instance.dispose();
      setChecks(null);
    };
  }, []);
  return checks;
}