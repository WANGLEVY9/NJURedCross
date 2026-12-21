'use client';

/**
 * Branches 0a / 0b / 0c of CONSOLE_ACTIVITY_SPEC §2.3 plus the shared read-only
 * information preview.
 *
 * 0a `configurationError` and 0b `relationshipError` return immediately after a
 * warning notice — no editor is mounted (activity-workspace-page.js:243-250).
 * 0c `readOnly` gets a disabled toolbar, a neutral notice and the read-only
 * information table from `GET …/information` (`:304-318`). Production downgrades
 * unmanageable activities to a read-only projection that may be *missing* write
 * fields, so this branch must be judged before every editor branch (§3.1).
 *
 * The preview is the one compliant Modal use in this domain: a temporary
 * read-only snapshot, never an editor (§5.4 row 4, NOTES §11.12).
 */
import { useMemo, type ReactNode } from 'react';
import { useCallback } from 'react';
import {
  normalizeWorkspaceDraft,
  workspaceResponsibleIds,
  type WorkspaceDraft,
} from '@njuredcross/shared/activity-workspace';
import { flexibleCapacity } from '@njuredcross/shared/activity-capacity';
import { activityRegion } from '@njuredcross/shared/activity-taxonomy';
import { positionLabel } from '@njuredcross/shared/position-labels';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Notice } from '@/components/ui/notice';
import { AsyncRegion } from '@/components/ui/async-region';
import { SkeletonRows } from '@/components/ui/skeleton';
import { openModal } from '@/components/ui/overlay';
import { activityConfig, readActivityInformation, readWorkspaceContent } from './draft-api';
import { DefinitionList, NoticeDocument } from './activity-bits';
import { useFlash } from '@/components/console/flash';
import type { ActivityRow, CatalogEvent } from './workspace-model';

/**
 * `scheduleType` is not in the shared forward list (§7.1) and `special-activity`
 * only forwards the duty helpers. The three schedule-mode values are transcribed
 * from public/app/shared/special-activity.js:4-9 so the preview wording matches;
 * validation itself never re-implements this — it stays in `workspaceDraftErrors`.
 */
const SCHEDULE_SPECIAL_TYPES: readonly string[] = ['schedule', 'hospital-examination', 'hospital-vaccination'];

export function isScheduleSpecial(special: unknown): boolean {
  const type = (special as { type?: unknown } | null | undefined)?.type;
  return typeof type === 'string' && SCHEDULE_SPECIAL_TYPES.includes(type);
}

/** activity-region-tag.js:11-30 — the persisted region, including legacy fields. */
export function isSuzhouActivity(record: unknown): boolean {
  const source = (record && typeof record === 'object' ? record : {}) as Record<string, unknown>;
  const settings = activityConfig(source);
  const content = source.content as Record<string, unknown> | undefined;
  const explicit = content?.region ?? source.region ?? source['活动地区'] ?? settings.region;
  const value = String(explicit ?? '').trim();
  if (/苏州/.test(value)) return true;
  if (/南京/.test(value)) return false;
  return (
    activityRegion({
      region: value,
      campus: (source.campus ?? source['校区']) as string | undefined,
      location: (source.location ?? source['地点']) as string | undefined,
      center: (source.center ?? source['组织类别'] ?? settings.center) as string | undefined,
      type: (source.type ?? source['活动类别']) as string | undefined,
      activityCategory: source.activityCategory as string | undefined,
    }) === 'suzhou'
  );
}

/**
 * activityRegionTitle (activity-region-tag.js:39-44) keeps the region tag with the
 * final two title characters when the line wraps. The native module returns DOM
 * nodes and is explicitly not forwardable (§7.4), so the text is reproduced here.
 */
export function ActivityRegionTitle({ name, record }: { name: string; record?: unknown }) {
  const title = String(name || '');
  if (!isSuzhouActivity(record)) return <>{title}</>;
  const chars = Array.from(title);
  const tail = chars.splice(-2).join('');
  return (
    <span className="activity-region-title">
      {chars.join('')}
      <span className="activity-region-title__tail">
        {tail}
        <span className="activity-region-tag">苏州</span>
      </span>
    </span>
  );
}

/* --------------------------------------------------------------------------
   0a / 0b — warning only, no editor
   -------------------------------------------------------------------------- */

export function ActivityConfigurationNotice() {
  return (
    <Notice tone="warning">
      活动配置不完整，暂不能编辑。请管理员从完整备份恢复主活动配置；已有报名记录未删除。
    </Notice>
  );
}

export function ActivityRelationshipNotice({ codes }: { codes?: unknown }) {
  const list = Array.isArray(codes) ? codes.map((code) => String(code)).join('、') : '';
  return (
    <Notice tone="warning">
      {`活动项目关系不完整或重复，暂不能编辑或发布。请管理员核对活动组 ID 与父活动 ID；问题代码：${list || 'unknown'}。已有报名记录未删除。`}
    </Notice>
  );
}

/* --------------------------------------------------------------------------
   Read-only preview — activity-information-preview.js (28 lines)
   -------------------------------------------------------------------------- */

export interface InformationPreviewProps {
  content: WorkspaceDraft;
  responsibleName?: string;
  projectOwnerName?: string;
  collaboratorNames?: string[];
  reviewerNames?: string[];
}

const shown = (text: unknown) => (text ? String(text) : '未填写');

function Schedule({ entries }: { entries: [string, ReactNode][] }) {
  return (
    <dl className="activity-preview__schedule">
      {entries.map(([label, text]) => (
        <div key={label} className="contents">
          <dt>{label}</dt>
          <dd>{shown(text)}</dd>
        </div>
      ))}
    </dl>
  );
}

function Metrics({ row }: { row: Partial<WorkspaceDraft> }) {
  const flexible = flexibleCapacity(row.flexibleCapacity);
  const cells: [string, string][] = [
    [shown(row.capacity), '招募人数 / 人'],
    [shown(row.serviceHours), '服务时长 / 小时'],
    [String(row.trainingHours || '0'), '培训时长 / 小时'],
    [String(row.travelHours || '0'), '交通时长 / 小时'],
  ];
  if (flexible) {
    cells.push([String(flexible), '弹性名额 / 人'], [String(Number(row.capacity) + flexible), '报名上限 / 人']);
  }
  return (
    <div className="activity-preview__metrics">
      {cells.map(([text, label]) => (
        <div key={label}>
          <strong className="t-data">{text}</strong>
          <span>{label}</span>
        </div>
      ))}
    </div>
  );
}

function People({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="activity-preview__people">
      <strong>{label}</strong>
      <div>
        <span>{children}</span>
      </div>
    </div>
  );
}

function PositionBlock({ content, row, index }: { content: WorkspaceDraft; row: Partial<WorkspaceDraft>; index: number }) {
  const grouped = content.bookingMode === 'grouped';
  const date = grouped ? row.date : content.date === content.endDate ? content.date : `${content.date} - ${content.endDate}`;
  return (
    <section className="activity-preview-position">
      <h3>{grouped ? `${positionLabel(index + 1)} · ${shown(row.name)}` : '活动安排'}</h3>
      <Schedule
        entries={[
          ['日期', date],
          ['时间', `${shown(row.start)}-${shown(row.end)}`],
          ['地点', row.location],
        ]}
      />
      <div className="activity-preview__work">
        <strong>工作内容</strong>
        <p>{shown(row.work)}</p>
      </div>
      <Metrics row={row} />
    </section>
  );
}

/** A saved snapshot in the original activity-paper style, never a live editor. */
export function ActivityInformationPreview({ content, responsibleName, projectOwnerName, collaboratorNames, reviewerNames }: InformationPreviewProps) {
  const special = content.special as { type?: string; dates?: string[]; places?: { location?: string; periods?: { start: string; end: string; capacity: string; serviceHours: string; trainingHours?: string; travelHours?: string }[] }[]; cutoffMinutes?: number } | undefined;
  const scheduled = isScheduleSpecial(special);
  const mode = scheduled
    ? '按日期、地点与时段报名'
    : content.bookingMode === 'grouped'
      ? '按岗位分别报名'
      : content.bookingMode === 'unified'
        ? '整体活动统一报名'
        : '岗位数量待选择';
  const collaborators = collaboratorNames ?? workspaceResponsibleIds(content).slice(1);
  const reviewers = reviewerNames ?? content.reviewerIds ?? [];
  const places = special?.places ?? [];
  const dates = special?.dates ?? [];

  return (
    <article className="activity-preview__paper activity-information-paper">
      <div className="activity-preview__meta">
        <Badge tone="accent">{content.category || '待选类别'}</Badge>
        <span>{content.region === 'suzhou' ? '苏州地区' : '南京地区'}</span>
      </div>
      <h2 className="activity-preview__title">
        <ActivityRegionTitle name={content.name} record={content} />
      </h2>
      <p className="activity-preview__mode">{mode}</p>
      {content.description ? <p className="activity-preview__description">{content.description}</p> : null}
      <Schedule
        entries={[
          ['日期', content.date === content.endDate ? content.date : `${shown(content.date)} - ${shown(content.endDate)}`],
          [
            '截止',
            scheduled
              ? `各班次开始前${Math.max(1440, Number(special?.cutoffMinutes) || 0)}分钟`
              : content.deadline?.replace('T', ' '),
          ],
        ]}
      />
      {content.projectOwnerId ? (
        <>
          <People label="立项负责人">{projectOwnerName || content.projectOwnerId}</People>
          <People label="协作负责人">{collaborators.join('、') || '未选择'}</People>
          <People label="审批人">{reviewers.join('、') || '未选择'}</People>
        </>
      ) : (
        <People label="活动负责人">{responsibleName || workspaceResponsibleIds(content).join('、') || '未选择'}</People>
      )}
      {scheduled ? (
        <section className="activity-preview-position">
          <Schedule entries={[['服务日期', dates.join('、')]]} />
          {places.map((place, index) => (
            <section className="stack-2" key={`${place.location ?? ''}-${index}`}>
              <h3>{place.location || '地点待填写'}</h3>
              {(place.periods ?? []).map((period, periodIndex) => (
                <p key={`${period.start}-${period.end}-${periodIndex}`}>
                  {`${period.start}–${period.end} · ${period.capacity}人 · 服务${period.serviceHours}小时／培训${period.trainingHours || 0}小时／交通${period.travelHours || 0}小时`}
                </p>
              ))}
            </section>
          ))}
          <p>{content.work || '工作内容待填写'}</p>
        </section>
      ) : content.bookingMode === 'grouped' ? (
        content.positions.map((row, index) => <PositionBlock key={row.id} content={content} row={row} index={index} />)
      ) : content.bookingMode === 'unified' ? (
        <PositionBlock content={content} row={content} index={0} />
      ) : null}
      <section className="activity-preview-notice">
        <h3>报名通知</h3>
        <NoticeDocument text={content.notice || ''} />
      </section>
    </article>
  );
}

/**
 * §5.4 row 4 — the compliant temporary read-only preview Modal.
 * `footer: []` in native means "no actions"; the host renders no footer bar.
 */
export function openActivityInformationPreview(content: WorkspaceDraft, title = '活动信息'): void {
  openModal({ title, width: 1100, body: <ActivityInformationPreview content={content} />, footer: null });
}

/* --------------------------------------------------------------------------
   0c — read-only information table
   -------------------------------------------------------------------------- */

const INFORMATION_COLUMNS = ['岗位', '日期 / 时间', '地点', '人数', '时长（小时）', '工作内容'];

function informationRows(events: CatalogEvent[]): string[][] {
  return events.map((event) => [
    String(event['岗位'] || event['活动名称'] || ''),
    `${event['报名日期'] || ''} ${event['报名时段'] || ''}`,
    String(event['地点'] || '未填写'),
    String(event['容量'] ?? '未填写'),
    `服务 ${event['服务时长'] ?? 0} / 培训 ${event['培训时长'] ?? 0} / 交通 ${event['交通时长'] ?? 0}`,
    String(event['工作内容'] || '未填写'),
  ]);
}

function ReadOnlyInformation({ events }: { events: CatalogEvent[] }) {
  const { parent, rows } = useMemo(() => {
    const list = events ?? [];
    const owner = list.find((event) => activityConfig(event).positionPlan) || list[0];
    const sessions = list.filter((event) => !activityConfig(event).positionPlan);
    return { parent: owner, rows: informationRows(sessions.length ? sessions : list) };
  }, [events]);

  return (
    <>
      <p className="t-secondary t-muted">{String(activityConfig(parent || {}).description || '')}</p>
      <div className="activity-registration-table" data-mobile-cards="true">
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                {INFORMATION_COLUMNS.map((text) => (
                  <th key={text} scope="col">
                    {text}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((cells, index) => (
                <tr key={`${cells[0]}-${cells[1]}-${index}`}>
                  {cells.map((text, cellIndex) => (
                    <td key={INFORMATION_COLUMNS[cellIndex]} data-label={INFORMATION_COLUMNS[cellIndex]} data-summary={cellIndex === 0 ? 'true' : undefined}>
                      {text}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <h3 className="t-h3">报名通知</h3>
      <NoticeDocument text={String(parent?.['通知草稿'] || '')} />
    </>
  );
}

/**
 * Branch 0c. The disabled toolbar is deliberate: a read-only projection can be
 * missing the fields a write needs, so no editor is offered at all.
 */
export function ActivityReadOnlyDetail({ row }: { row: ActivityRow }) {
  const id = row.id;
  return (
    <div className="activity-detail">
      <div className="activity-draft-toolbar">
        <Button disabled title="当前账号无此活动的操作权限">
          活动信息修改
        </Button>
        <Button disabled title="当前账号无此活动的操作权限">
          更多操作
        </Button>
      </div>
      <Notice tone="neutral">当前账号无此活动的操作权限，仅可查看活动信息。</Notice>
      <div className="activity-registration-content">
        <AsyncRegion
          load={() => readActivityInformation(id)}
          errorTitle="活动信息加载失败"
          skeleton={<SkeletonRows count={4} />}
        >
          {(data) => <ReadOnlyInformation events={data.events ?? []} />}
        </AsyncRegion>
      </div>
    </div>
  );
}

/** Normalises a saved snapshot for the preview; a malformed draft never paints. */
export function previewContent(content: unknown): WorkspaceDraft | null {
  try {
    return normalizeWorkspaceDraft(content);
  } catch {
    return null;
  }
}

/** 各阶段共用的只读信息预览入口：有工作区配置时优先读完整 workspace-content 渲染结构化预览，其余回退 information 投影。 */
export function useInformationPreview(eventId: string, fallback: CatalogEvent | null | undefined) {
  const { notify } = useFlash();
  return useCallback(async () => {
    try {
      const hasWorkspace = Boolean(activityConfig(fallback).workspaceSubmission);
      if (hasWorkspace) {
        try {
          const workspace = await readWorkspaceContent(eventId);
          if (workspace?.content) {
            openModal({
              title: '活动信息',
              width: 1100,
              footer: null,
              body: (
                <ActivityInformationPreview
                  content={workspace.content}
                  responsibleName={workspace.responsibleName}
                  projectOwnerName={workspace.projectOwnerName}
                  collaboratorNames={workspace.collaboratorNames}
                  reviewerNames={workspace.reviewerNames}
                />
              ),
            });
            return;
          }
        } catch {
          // 权限或历史投影无 workspace-content 时平滑降级到只读 information 视图。
        }
      }
      const payload = await readActivityInformation(eventId);
      const target = (payload.events ?? []).find((item) => item._id === eventId) ?? fallback;
      const shown = (value: unknown) => String(value ?? '') || '未填写';
      openModal({
        title: '活动信息',
        width: 1100,
        footer: null,
        body: (
          <DefinitionList
            items={[
              ['活动名称', shown(target?.['活动名称'])],
              ['日期', shown(target?.['报名日期'])],
              ['时段', shown(target?.['报名时段'])],
              ['地点', shown(target?.['地点'])],
              ['工作内容', shown(target?.['工作内容'])],
              ['通知', <NoticeDocument key="notice" text={String(target?.['通知草稿'] || '')} />],
            ]}
          />
        ),
      });
    } catch (error) {
      notify({ tone: 'error', title: '活动信息加载失败', message: (error as Error)?.message });
    }
  }, [eventId, fallback, notify]);
}