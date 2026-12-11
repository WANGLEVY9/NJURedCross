'use client';

/**
 * 列表面板 —— `showcase.js:406-458`：八列 DataTable + 右栏 inspector + 删除确认。
 *
 * §5.0 第 6 行：原生 `showcase.js:379` 的 `window.confirm` 换成 `confirmAction`
 * （Modal kind，tone danger）。取消 resolve false → 静默 return，不发 DELETE、
 * 不弹错误 toast。不需要 requirePhrase：Box 封面文件仍在，记录可重新导入。
 * `DataTable` 没有受控选择 API，也不需要选择：写操作一律离开网格进抽屉。
 */
import { useCallback, useMemo, useState } from 'react';
import { Image as ImageIcon, Pencil, Trash2 } from 'lucide-react';
import { date, fullDateTime } from '@njuredcross/shared/format';
import { useConsoleChrome } from '@/components/console/chrome';
import { useFlash } from '@/components/console/flash';
import { ReloadAction } from '@/components/ui/async-region';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { DataTable, type DataTableColumn } from '@/components/ui/data-table';
import { EmptyState } from '@/components/ui/empty-state';
import { confirmAction } from '@/components/ui/overlay';
import { ApiError } from '@/lib/api';
import { showcaseApi } from '../api';
import { CopyableId, DefinitionList, reportWriteFailure } from '../bits';
import type { ShowcaseItem } from '../model';
import { EditDrawer } from './edit-drawer';
import { ShowcaseSection } from './section';

export function ListPanel({
  items,
  categories,
  reload,
}: {
  items: ShowcaseItem[];
  categories: readonly string[];
  reload: () => Promise<void>;
}) {
  const { notify } = useFlash();
  const { openInspector } = useConsoleChrome();
  const [editItem, setEditItem] = useState<ShowcaseItem | null>(null);

  const openEdit = useCallback((item: ShowcaseItem) => setEditItem(item), []);

  const removeItem = useCallback(
    async (item: ShowcaseItem) => {
      const confirmed = await confirmAction({
        tone: 'danger',
        title: '删除展示条目',
        description: item.title,
        details: ['只删除列表记录，Box 里的封面文件仍会保留。'],
        confirmLabel: '删除条目',
      });
      if (!confirmed) return;
      try {
        await showcaseApi.remove(item.id);
        notify({ tone: 'success', title: '已删除', message: item.title });
        await reload();
      } catch (error) {
        if (error instanceof ApiError) {
          notify({ tone: 'warning', title: '删除未生效', message: error.message });
          return;
        }
        reportWriteFailure(notify, error, '删除失败');
      }
    },
    [notify, reload],
  );

  const showInspector = useCallback(
    (item: ShowcaseItem) => {
      openInspector({
        eyebrow: '展示条目',
        title: item.title,
        subtitle: item.showGroup || '未分类',
        body: (
          <DefinitionList
            items={[
              ['条目编号', <CopyableId key="id" value={item.id} />],
              ['链接', item.link ? <CopyableId key="link" value={item.link} /> : '（无）'],
              ['来源', item.source || '—'],
              ['封面', item.coverPath ? '已上传' : '无'],
              ['排序', String(item.order ?? 0)],
              ['创建时间', item.createdAt ? fullDateTime(item.createdAt) : '—'],
            ]}
          />
        ),
        footer: (
          <Button variant="primary" size="sm" icon={Pencil} onClick={() => openEdit(item)}>
            编辑
          </Button>
        ),
      });
    },
    [openEdit, openInspector],
  );

  const columns = useMemo<DataTableColumn<ShowcaseItem>[]>(
    () => [
      {
        key: 'title',
        label: '标题',
        strong: true,
        render: (row) => (
          <div className="stack-1">
            <span className="t-secondary t-strong t-clamp-1">{row.title}</span>
            <span className="t-caption t-faint t-clamp-1">{row.link || '（无链接）'}</span>
          </div>
        ),
      },
      {
        key: 'showGroup',
        label: '展示分类',
        sortable: false,
        value: (row) => row.showGroup || '',
        render: (row) => (row.showGroup ? <Badge tone="accent">{row.showGroup}</Badge> : <Badge tone="warning">未分类</Badge>),
      },
      { key: 'group', label: '原分组', value: (row) => row.group || '' },
      { key: 'source', label: '来源', value: (row) => row.source || '' },
      {
        key: 'cover',
        label: '封面',
        sortable: false,
        value: (row) => (row.coverPath ? '已上传' : '无'),
        render: (row) => <Badge tone={row.coverPath ? 'success' : 'neutral'}>{row.coverPath ? '已上传' : '无'}</Badge>,
      },
      {
        key: 'order',
        label: '排序',
        align: 'right',
        value: (row) => row.order ?? 0,
        render: (row) => <span className="t-data">{String(row.order ?? 0)}</span>,
      },
      {
        key: 'createdAt',
        label: '创建时间',
        sortable: false,
        // 原生这里是 fmt.date，不是 fullDateTime（inspector 才用 fullDateTime）。
        render: (row) => <span className="t-caption">{row.createdAt ? date(row.createdAt) : '—'}</span>,
      },
      {
        key: 'actions',
        label: '操作',
        sortable: false,
        tight: true,
        render: (row) => (
          <div className="row-2">
            <Button
              variant="secondary"
              size="sm"
              icon={Pencil}
              onClick={(event) => {
                event.stopPropagation();
                openEdit(row);
              }}
            >
              编辑
            </Button>
            <Button
              variant="ghost"
              size="sm"
              icon={Trash2}
              onClick={(event) => {
                event.stopPropagation();
                void removeItem(row);
              }}
            >
              删除
            </Button>
          </div>
        ),
      },
    ],
    [openEdit, removeItem],
  );

  return (
    <>
      <ShowcaseSection
        label="列表管理"
        title={`展示条目（${items.length}）`}
        description="改栏目决定展示墙分节；排序越小越靠前；删除条目不会删除 Box 封面文件。"
        actions={<ReloadAction reload={reload} label="刷新" />}
      >
        {items.length ? (
          <DataTable<ShowcaseItem>
            columns={columns}
            rows={items}
            getKey={(row) => row.id}
            searchPlaceholder="搜索标题、分类或来源"
            searchKeys={['title', 'showGroup', 'group']}
            countLabel={(count) => `${count} 条展示条目`}
            onRowClick={showInspector}
          />
        ) : (
          <EmptyState icon={ImageIcon} title="还没有展示条目" description="在上方粘贴公众号链接，一键提取后条目会出现在这里。" />
        )}
      </ShowcaseSection>

      {editItem ? (
        <EditDrawer item={editItem} categories={categories} onClosed={() => setEditItem(null)} onDone={reload} />
      ) : null}
    </>
  );
}