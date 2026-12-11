/**
 * 服务/时长链的跨切片冻结契约（CONSOLE_ACTIVITY_SPEC §6.6 #6）。
 *
 * 为什么单独一个文件：`service-records.tsx`（原生 activity-service.js）与
 * `hours-embed.tsx`（原生 hours-workspace.js）互相引用——前者 `kind==='hours'`
 * 时委托后者，后者又复用前者的记录表；献血看板 `blood-phase-board.tsx` 同时被
 * 两者消费。三个文件由不同切片并行实现，若各自声明 props 就会在合并时漂移。
 * 这里只放形状，不放实现，主代理独占。
 *
 * 句柄语义逐字对齐原生（不要「改进」）：
 *  - activity-service.js:76-79 —— hasUnsaved 看草稿 dirty，isSaving 看 busy，
 *    discard 清空整张草稿表，focusWorkspace 滚到工作区顶部。
 *  - hours-workspace.js:312-314 —— **hasUnsaved 就是 busy**，不是 dirty；
 *    focusWorkspace 仅在 review 已加载时滚动，否则记一个待聚焦标记。
 *  - special-registry-workspace.js:83 —— 组合层只聚合 isSaving/hasUnsaved，
 *    不暴露 focusWorkspace/discard。
 */
import type { ReactNode } from 'react';
import type { ServiceEvent, ServiceLedgerRow, ServiceRegistrationRow } from './service-state';

/** 原生 node.hasUnsaved / isSaving / discard / focusWorkspace 的 React 等价。 */
export interface ServiceHandle {
  hasUnsaved(): boolean;
  isSaving(): boolean;
  /** 清空全部未提交草稿。只有服务工作区有；时长工作区没有。 */
  discard(): void;
  focusWorkspace(): void;
}

/** 时长工作区没有 discard —— 它的未保存态就是「正在保存」。 */
export type HoursHandle = Omit<ServiceHandle, 'discard'>;

/** 组合层（登记总表 / 历史工作区）只读这两个。 */
export type WorkspaceBusyHandle = Pick<ServiceHandle, 'hasUnsaved' | 'isSaving'>;

/** service-records.js:6-13 的行形状，原生由调用方投影后传入。 */
export interface ServiceRecordRow {
  id: string;
  name: string;
  studentId: string;
  context?: string;
  status: string;
  tone: 'success' | 'error' | 'neutral' | 'pending' | 'waiting';
  hours: { serviceHours?: number | null; trainingHours?: number | null; travelHours?: number | null };
  enabled: boolean;
  note?: string;
  action: string;
}

export interface ServiceRecordTableProps {
  rows: readonly ServiceRecordRow[];
  selected: ReadonlySet<string>;
  open: (row: ServiceRecordRow) => void;
  onSelect: (id: string, checked: boolean) => void;
  busy?: boolean;
}

/** blood-phase-board.js:9 的入参，逐字保留可选性与默认值。 */
export interface BloodBoardRow {
  id: string;
  activityId: string;
  name: string;
  studentId: string;
  registration: ServiceRegistrationRow;
}

export interface BloodPhaseBoardProps {
  events: readonly ServiceEvent[];
  rows: readonly BloodBoardRow[];
  selected: ReadonlySet<string>;
  onSelect: (id: string, checked: boolean) => void;
  onOpen: (row: BloodBoardRow) => void;
  label: (row: BloodBoardRow) => string;
  enabled: (row: BloodBoardRow) => boolean;
  phase: string;
  /** 原生把批量按钮塞进调用方的工具条；React 里改为受控渲染位置。 */
  batchMode?: boolean;
  onBatchMode?: (next: boolean) => void;
  /** 原生用 scrollState 对象跨重绘保留横向滚动位置。 */
  scrollLeft?: number;
  onScrollLeft?: (value: number) => void;
}

/**
 * `bloodBoard` —— 原生 serviceWorkspace/hoursWorkspace 收到的看板注入。
 * switcher/weekPicker 是调用方渲染好的节点，工作区只负责摆放。
 * `view` 与 workspace-legacy-model.ts 的 `BloodBoard.view` 同源（§6.6 契约 5）：
 * 缺省视作 list，只有 'board' 才把记录表换成排班看板。
 */
export interface BloodBoardInjection {
  view?: 'board' | 'list';
  events: readonly ServiceEvent[];
  switcher?: ReactNode;
  weekPicker?: ReactNode;
}

export interface ServiceRecordsProps {
  event: ServiceEvent;
  events?: readonly ServiceEvent[];
  registrations: readonly ServiceRegistrationRow[];
  ledger: readonly ServiceLedgerRow[];
  /** 'hours' 时整个工作区委托给时长链（activity-service.js:26）。 */
  kind?: 'service' | 'checkins' | 'hours';
  actor: string;
  superAdmin: boolean;
  onSaved: () => void | Promise<void>;
  onNavigate?: (registrationId: string) => void;
  bloodBoard?: BloodBoardInjection;
}

export interface HoursEmbedProps {
  event: ServiceEvent;
  actor: string;
  superAdmin: boolean;
  onSaved: () => void | Promise<void>;
  onNavigate?: (registrationId: string) => void;
  bloodBoard?: BloodBoardInjection;
  /** 登记总表固定 'all'：已通过的时长刷新后仍要可见（special-registry-workspace.js:36）。 */
  initialFilter?: string;
}