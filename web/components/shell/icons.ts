import {
  ArrowRight,
  ArrowUpRight,
  CalendarDays,
  ChevronRight,
  DoorOpen,
  Heart,
  LockKeyhole,
  Megaphone,
  Menu,
  MessageSquareQuote,
  Package,
  Palette,
  Search,
  Send,
  UserRound,
  X,
  type LucideIcon,
} from 'lucide-react';

/**
 * The native shell names icons from its own sprite; the web foundation uses
 * lucide-react. This is the one place the two vocabularies meet, so a page agent
 * can keep passing native icon names.
 */
export const SHELL_ICONS: Readonly<Record<string, LucideIcon>> = {
  door: DoorOpen,
  calendar: CalendarDays,
  megaphone: Megaphone,
  heart: Heart,
  box: Package,
  user: UserRound,
  lock: LockKeyhole,
  quote: MessageSquareQuote,
  menu: Menu,
  close: X,
  search: Search,
  palette: Palette,
  arrowRight: ArrowRight,
  chevron: ChevronRight,
  external: ArrowUpRight,
  send: Send,
};

export function shellIcon(name: string): LucideIcon {
  return SHELL_ICONS[name] ?? ArrowRight;
}