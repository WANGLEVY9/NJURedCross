/**
 * console-sections — the operations console's single section map.
 *
 * Rail, mobile navigation, shortcuts and legacy-route highlighting all read
 * this one list natively, so the React console must not re-declare labels,
 * groups, icons or scope requirements. `visibleConsoleSections` takes the
 * permission predicate as an argument, which keeps the whole module pure.
 */
export {
  CONSOLE_SECTIONS,
  consoleSection,
  visibleConsoleSections,
} from '../../../public/app/console/navigation.js';