export interface ConsoleSection {
  path: string;
  label: string;
  iconName: string;
  group: string;
  description: string;
  /** Omitted means every console account may open it. */
  scope?: string;
  /** Shared entries stay visible even without the scope; the page itself gates. */
  sharedEntry?: boolean;
}

export declare const CONSOLE_SECTIONS: readonly ConsoleSection[];

/** Resolves sub-pages to their owning section, including the legacy aliases. */
export declare function consoleSection(pathname: string): ConsoleSection | null;

export declare function visibleConsoleSections(
  canAccess: (scope: string) => boolean,
): ConsoleSection[];