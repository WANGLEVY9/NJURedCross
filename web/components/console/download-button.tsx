'use client';

import { useEffect, useRef, useState } from 'react';
import { Button, type ButtonProps } from '@/components/ui/button';

interface DownloadProps extends Omit<ButtonProps, 'onClick'> {
  onDownload: (signal: AbortSignal) => Promise<void>;
}

/** Only for fetching files. Decisions, archiving and other writes have their
 * own busy guards and must not be passed to this control. */
export function useDownloadAction(onDownload: DownloadProps['onDownload'], onError: (message: string) => void) {
  const current = useRef<AbortController | null>(null);
  const [active, setActive] = useState(false);
  useEffect(() => () => {
    current.current?.abort();
    current.current = null;
  }, []);

  const run = async () => {
    if (current.current) return;
    const controller = new AbortController();
    current.current = controller;
    setActive(true);
    try {
      await onDownload(controller.signal);
    } catch (error) {
      if (!controller.signal.aborted) onError((error as Error)?.message || '文件下载未完成，请重试。');
    } finally {
      if (current.current === controller) {
        current.current = null;
        setActive(false);
      }
    }
  };

  return { active, start: () => void run(), cancel: () => current.current?.abort() };
}

export function DownloadButton({ onDownload, children, ...props }: DownloadProps) {
  // The overlay host lives outside ConsoleShell. File controls in its
  // drawers must also work without a console flash provider.
  const [failure, setFailure] = useState('');
  const { active, start, cancel } = useDownloadAction(onDownload, setFailure);
  if (active) {
    return (
      <Button size={props.size} variant="secondary" className={props.className} onClick={cancel}>
        取消下载
      </Button>
    );
  }
  return (
    <>
      <Button {...props} onClick={() => { setFailure(''); start(); }}>{children}</Button>
      {failure ? <span role="alert" className="t-caption">{failure}</span> : null}
    </>
  );
}
