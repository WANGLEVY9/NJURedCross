'use client';

/**
 * Right-hand context column — port of `shell.js:322-380`.
 * ≥1241px it is a persistent column inside `.wsbody`; at ≤1240px the same
 * content becomes a Drawer, exactly as native does. Pages never render their
 * own detail panel: they call `openInspector({ title, body, footer })`.
 */
import { useCallback } from 'react';
import { shellIcon } from '@/components/shell/icons';
import { IconButton } from '@/components/ui/button';
import { Drawer } from '@/components/ui/overlay';
import { useConsoleChrome } from './chrome';
import { useMediaQuery } from './use-media';

export const INSPECTOR_QUERY = '(max-width: 1240px)';

export function ConsoleInspector() {
  const { inspector, closeInspector } = useConsoleChrome();
  const narrow = useMediaQuery(INSPECTOR_QUERY);

  const dismiss = useCallback(() => {
    inspector?.onClose?.();
    closeInspector();
  }, [inspector, closeInspector]);

  if (!inspector) return null;

  if (narrow) {
    return (
      <Drawer
        open
        title={inspector.title}
        eyebrow={inspector.eyebrow}
        description={inspector.subtitle}
        footer={inspector.footer}
        onOpenChange={(next) => {
          if (!next) dismiss();
        }}
      >
        {inspector.body}
      </Drawer>
    );
  }

  return (
    <aside className="inspector" aria-label={inspector.title}>
      <header className="inspector__head row-3 row-top">
        <div className="stack-1 flex-1">
          {inspector.eyebrow ? <p className="t-label">{inspector.eyebrow}</p> : null}
          <h2 className="t-h3">{inspector.title}</h2>
          {inspector.subtitle ? <p className="t-caption">{inspector.subtitle}</p> : null}
        </div>
        <IconButton label="关闭详情" icon={shellIcon('close')} keys={['Esc']} variant="ghost" onClick={dismiss} />
      </header>
      <div className="inspector__body">{inspector.body}</div>
      {inspector.footer ? <div className="inspector__foot">{inspector.footer}</div> : null}
    </aside>
  );
}