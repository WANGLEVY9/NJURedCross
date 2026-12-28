/**
 * 流程 — the three-step service flow (native plaza-layout.js:20-25, called with
 * the explicit label 流程 rather than the default 参与流程). Chrome is the shared
 * PlazaFlow band (Owner round-5); the numbered seal replaces the icon badge, so
 * the step heading no longer needs to carry the number itself.
 */
import { PlazaFlow } from '@/components/portal/plaza-flow';
import type { OutreachStep } from './outreach-model';

export function OutreachFlow({ steps }: { steps: readonly OutreachStep[] }) {
  return (
    <PlazaFlow
      label="流程"
      steps={steps.map(({ title, description }) => ({ title, description }))}
    />
  );
}