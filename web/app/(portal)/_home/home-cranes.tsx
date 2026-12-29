'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { useAsyncRegion } from '@/components/ui/async-region';
import { getSessionState, request } from '@/lib/api';
import { leaveTo } from '@/lib/navigation';
import { Crane, CraneArt, type CraneMessage } from './crane-art';
import { CraneComposer } from './crane-composer';

interface CranesPayload {
  items?: CraneMessage[];
}

const SLOTS = 12;

export function HomeCranes() {
  const region = useAsyncRegion<CraneMessage[]>({
    load: async () => {
      const payload = await request<CranesPayload>('/api/public/cranes');
      return payload.items || [];
    },
  });
  const [composerOpen, setComposerOpen] = useState(false);
  const [reading, setReading] = useState<number | null>(null);
  const messages = (region.data ?? []).slice(0, SLOTS);
  const current = reading == null ? undefined : messages[reading];
  const hint =
    region.error || region.refreshError
      ? '寄语暂未加载，你仍可以写下自己的心意。'
      : messages.length
        ? '轻触带信封的纸鹤，读一封寄语。'
        : '第一份善意，等你写下。寄语经审核通过后，就会化作这里的一只纸鹤。';

  const openComposer = () => {
    if (!getSessionState().authenticated) {
      leaveTo('/login?next=%2F');
      return;
    }
    setComposerOpen(true);
  };

  return (
    <section className="home-cranes" aria-labelledby="home-cranes-title">
      <div className="home-cranes__head">
        <div>
          <h2 id="home-cranes-title">让善意，乘风而行</h2>
          <p>把想说的话，折进一只纸鹤。</p>
        </div>
        <div className="home-cranes__reader" aria-live="polite" aria-atomic="true">
          {!current && <p className="home-cranes__hint" role="status">{hint}</p>}
          {messages.map((message, index) => (
            <div className="home-crane__note" key={message.id ?? index} id={`crane-note-${index}`} hidden={reading !== index}>
              <span>{message.content}</span>
              <small>—— {message.author || '一位南大志愿者'}</small>
            </div>
          ))}
        </div>
        <Button variant="secondary" onClick={openComposer}>
          写下寄语
        </Button>
      </div>
      <div className="home-cranes__sky" role="group" aria-label="纸鹤寄语，悬停、聚焦或轻触纸鹤阅读">
        {Array.from({ length: SLOTS }, (_, index) =>
          messages[index] ? (
            <Crane
              key={messages[index].id ?? index}
              index={index}
              message={messages[index]}
              active={reading === index}
              onPreview={() => {
                document.getElementById(`crane-note-${index}`)?.scrollTo({ top: 0 });
                setReading(index);
              }}
              onDismiss={() => setReading((last) => last === index ? null : last)}
            />
          ) : (
            <div key={index} className={`home-crane home-crane--${index} home-crane--decoration`} aria-hidden="true">
              <CraneArt />
            </div>
          ),
        )}
      </div>
      <CraneComposer open={composerOpen} onOpenChange={setComposerOpen} />
    </section>
  );
}