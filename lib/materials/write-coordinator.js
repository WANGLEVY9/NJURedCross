import { DatabaseSync } from 'node:sqlite';
import { mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import {
  assertRequestActive,
  currentRequestBudget,
} from '../http/request-budget.js';

function busy(error) {
  return error?.errcode === 5 || error?.errcode === 6;
}

export async function createWriteCoordinator(file, {
  waitMs = 30_000,
  retryMs = 25,
  maxPendingRequests = 64,
  mode = 'write',
  requestEntry = false,
} = {}) {
  if (
    !Number.isSafeInteger(waitMs) || waitMs <= 0
    || !Number.isSafeInteger(retryMs) || retryMs <= 0
    || !Number.isSafeInteger(maxPendingRequests)
    || maxPendingRequests < 1
    || typeof requestEntry !== 'boolean'
    || !['write', 'shared', 'exclusive'].includes(mode)
  ) {
    throw new TypeError('Lock waiting settings must be positive integers');
  }

  await mkdir(dirname(file), { recursive: true, mode: 0o700 });

  // This file is only for coordination, never for receipt storage.
  const initial = new DatabaseSync(file);
  try {
    initial.exec(`
      PRAGMA busy_timeout = 0;
      CREATE TABLE IF NOT EXISTS coordinator (
        id INTEGER PRIMARY KEY
      );
    `);
  } finally {
    initial.close();
  }
  function timeoutWaiting() {
    return Object.assign(new Error('等待共享写锁超时，请稍后重试。'), {
      statusCode: 503, code: 'write_lock_timeout',
    });
  }

  // Only a lock at the entry to a request can guarantee no business
  // operation has started. Never rewrite a failure thrown by task().
  function checkAdmission() {
    try {
      assertRequestActive();
    } catch (error) {
      if (requestEntry && error?.code === 'external_request_timeout') throw timeoutWaiting();
      throw error;
    }
  }

  let pendingRequests = 0;
  return async function withWriteLock(task) {
    checkAdmission();

    if (typeof task !== 'function') {
      throw new TypeError('缺少共享写入操作。');
    }

    if (pendingRequests >= maxPendingRequests) {
      throw Object.assign(
        new Error('共享写入请求较多，请稍后重试。'),
        { statusCode: 503, code: 'write_lock_busy' },
      );
    }

    pendingRequests++;
    let db;
    let acquired = false;
    const deadline = Date.now() + waitMs;

    try {
      db = new DatabaseSync(file);
      db.exec('PRAGMA busy_timeout = 0');

      while (!acquired) {
        checkAdmission();
        if (Date.now() >= deadline) throw timeoutWaiting();

        try {
          if (mode === 'shared') {
            // Pin a read lock: other identity requests can enter concurrently,
            // while offline maintenance uses BEGIN EXCLUSIVE on this file.
            db.exec('BEGIN');
            try { db.prepare('SELECT id FROM coordinator LIMIT 1').get(); }
            catch (error) { db.exec('ROLLBACK'); throw error; }
          } else {
            db.exec(mode === 'exclusive' ? 'BEGIN EXCLUSIVE' : 'BEGIN IMMEDIATE');
          }
          acquired = true;
        } catch (error) {
          if (!busy(error)) throw error;
          const remainingMs = deadline - Date.now();
          if (remainingMs > 0) {
            try {
              await delay(Math.min(retryMs, remainingMs), undefined, {
                signal: currentRequestBudget()?.signal,
              });
            } catch (error) {
              checkAdmission();
              throw error;
            }
          }
        }
      }

      checkAdmission();
      return await task();
    } finally {
      try {
        if (acquired) db.exec('ROLLBACK');
      } finally {
        try {
          db?.close();
        } finally {
          pendingRequests--;
        }
      }
    }
  };
}
