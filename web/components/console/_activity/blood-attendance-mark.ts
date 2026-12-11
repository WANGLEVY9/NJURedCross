'use client';

// 不含 JSX 故用 createElement；印章由原生 public 目录经 /assets/ 提供，
// web/public 没有该文件，next/image 会在构建期改写并重新优化它。
import { createElement, type ReactElement } from 'react';
import type { ServiceRegistrationRow } from './service-state';

export type BloodAttendanceRow = Partial<ServiceRegistrationRow> | null | undefined;

export function hasBloodCheckin(row: BloodAttendanceRow): boolean {
  return row?.['报名状态'] === '已签到';
}

export function bloodAttendanceMark(row: BloodAttendanceRow): ReactElement {
  if (hasBloodCheckin(row) || row?.['签到行ID']) {
    return createElement('img', {
      className: 'blood-checkin-stamp',
      src: '/assets/nju-red-cross-stamp-128.webp',
      alt: '已签到',
      width: 64,
      height: 64,
      decoding: 'async',
    });
  }
  if (row?.['签到照片ID']) return createElement('small', { className: 'blood-checkin-photo' }, '待核验');
  return createElement('small', { className: 'blood-checkin-pending' }, '未签到');
}