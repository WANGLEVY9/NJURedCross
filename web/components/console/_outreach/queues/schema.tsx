'use client';

/**
 * 数据结构（SPEC §3.5，outreach.js:1550-1583）—— 纯只读预览，没有任何写操作。
 *
 * 每表一个 dense region：命中字段 success + check，缺失/额外字段各自一条 caption。
 * 原生没有「tables 为空」分支，这里按 §3.5 补齐 EmptyState。
 */
import { useEffect } from 'react';
import { Check } from 'lucide-react';
import type { AsyncRegionController } from '@/components/ui/async-region';
import { Badge } from '@/components/ui/badge';
import { EmptyState } from '@/components/ui/empty-state';
import { SkeletonRows } from '@/components/ui/skeleton';
import { RegionShell } from '../bits';
import type { SchemaPreviewPayload } from '../model';
import { QueueRegion } from './bits';

export function SchemaView({
  region,
  registerReload,
}: {
  region: AsyncRegionController<SchemaPreviewPayload>;
  registerReload: (reload: (() => Promise<void>) | null) => void;
}) {
  const { reload } = region;
  useEffect(() => {
    registerReload(reload);
    return () => registerReload(null);
  }, [registerReload, reload]);

  return (
    <RegionShell<SchemaPreviewPayload> region={region} errorTitle="结构预览无法加载" skeleton={<SkeletonRows count={4} />}>
      {(payload) => {
        const tables = payload.tables ?? [];
        if (!tables.length) return <EmptyState title="没有可预览的表结构" />;
        return (
          <div className="stack-5">
            {tables.map((table) => (
              <QueueRegion
                key={table.name}
                dense
                label={table.exists ? '已存在' : '尚未创建'}
                title={table.name}
                description={table.purpose}
                actions={<Badge tone={table.exists ? 'success' : 'warning'}>{table.exists ? '已存在' : '待创建'}</Badge>}
              >
                <div className="stack-3">
                  <div className="row-2 row-wrap">
                    {table.columns.map((column) => {
                      const matched = table.matchedColumns.includes(column);
                      return (
                        <Badge key={column} tone={matched ? 'success' : 'neutral'} icon={matched ? Check : undefined}>
                          {column}
                        </Badge>
                      );
                    })}
                  </div>
                  {table.missingColumns.length ? <p className="t-caption">缺少字段：{table.missingColumns.join('、')}</p> : null}
                  {table.extraColumns.length ? <p className="t-caption t-faint">额外字段：{table.extraColumns.join('、')}</p> : null}
                </div>
              </QueueRegion>
            ))}
          </div>
        );
      }}
    </RegionShell>
  );
}