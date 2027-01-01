'use client';

import { useEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';
import { mountClimate } from '@njuredcross/shared/climate';
import { observePageResources, timeBrowserPhase } from '@/lib/telemetry';
import ClimateLoading from '../loading';

export function ClimateView() {
  const slot = useRef<HTMLDivElement>(null);
  const route = usePathname() || '/games/climate';
  useEffect(() => observePageResources(), []);
  useEffect(() => {
    if (!slot.current) return;
    const dispose = mountClimate(slot.current);
    void timeBrowserPhase(route, 'paint', () =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
      }),
    );
    return dispose;
  }, [route]);
  // mountClimate replaces the fallback synchronously with the first game view.
  return <div className="cs-slot" ref={slot}><ClimateLoading /></div>;
}
