import { ServiceDesk } from '@/components/portal/service-desk';
import type { OutreachChannel } from './outreach-model';

export function OutreachChannels({ channels }: { channels: readonly OutreachChannel[] }) {
  return <ServiceDesk items={channels} />;
}