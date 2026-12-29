import { ServiceDesk } from '@/components/portal/service-desk';
import type { ServiceCard } from './services';

export function ServiceCards({ cards }: { cards: readonly ServiceCard[] }) {
  return <ServiceDesk items={cards} materials />;
}