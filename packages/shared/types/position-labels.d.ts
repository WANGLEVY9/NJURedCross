/** One numbering scheme for positions across roster, hours, service and receipt. */
export interface PositionRow {
  _id?: string;
  活动ID?: string;
  岗位?: string;
  name?: string;
  报名日期?: string;
  报名时段?: string;
  地点?: string;
  报名页配置?: string | Record<string, unknown>;
  [key: string]: unknown;
}

/** A position plan entry: the row shape plus the plan's own field names. */
export interface PositionPlanPosition extends PositionRow {
  location?: string;
  campus?: string;
  start?: string;
  end?: string;
  eventId?: string;
}

export interface PositionEntry {
  number: number;
  label: string;
  name: string;
  eventId: string;
  location: string;
  campus: string;
  date: string;
  slot: string;
}

export interface PositionLabels {
  entries: PositionEntry[];
  entryFor(row: PositionRow | null | undefined): PositionEntry | null;
  labelFor(row: PositionRow | null | undefined): string;
  legend: string;
}

export interface PositionMapItem {
  code: string;
  index: number;
  name: string;
  number?: number;
  label?: string;
  eventId?: string;
  location?: string;
  campus?: string;
  date?: string;
  slot?: string;
}

/** Keyed by unique position name, otherwise by event id or label. */
export interface PositionMap extends Map<string, PositionMapItem> {
  entryFor?: (row: PositionRow) => PositionMapItem | null;
}

/** '岗位一' … '岗位九百九十九'; 1000 and above stay in Arabic digits. */
export declare function positionLabel(number: number): string;
export declare function createPositionLabels(options?: {
  event?: PositionRow;
  events?: readonly PositionRow[];
  registrations?: readonly PositionRow[];
}): PositionLabels;
/** The numeral alone, without the 岗位 prefix. */
export declare function numeral(index: number | string): string;
export declare function positionCode(index: number | string): string;
export declare function buildPositionMap(
  positions?: readonly (string | PositionPlanPosition)[],
): PositionMap;
export declare function buildPositionMapFromRows(rows?: readonly PositionRow[]): PositionMap;
export declare function labelPosition(
  map: PositionMap | null | undefined,
  name: string | PositionRow | null | undefined,
): string;
/** Empty for a single position: a legend of one adds nothing. */
export declare function positionLegend(map: PositionMap | null | undefined): string;