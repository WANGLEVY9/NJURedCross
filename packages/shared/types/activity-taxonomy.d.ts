/** Organisational category axis. Seven categories, independent of region. */
export declare const ACTIVITY_CATEGORY_OPTIONS: readonly string[];

/** Historical keys are preserved without rewriting persisted records. */
export declare function canonicalActivityCategory(value: string): string;

export interface ActivityLike {
  activityCategory?: string;
  center?: string;
  type?: string;
  campus?: string;
  location?: string;
  region?: string;
}

/** Falls back to '未分类' rather than inventing a category. */
export declare function activityKind(event: ActivityLike): string;
export declare function activityRegion(event: ActivityLike): 'nanjing' | 'suzhou';
export declare function categoryFacets(
  events: ActivityLike[],
  options?: readonly string[],
): string[];

export interface ActivityFeedbackFormSchema {
  label: string;
  /** [fieldKey, questionLabel] pairs, in render order. */
  fields: string[][];
}

/** Keyed by template id: 'simple-rating' | 'short-summary' | 'ihl'. */
export declare const ACTIVITY_FEEDBACK_FORMS: Readonly<
  Record<string, ActivityFeedbackFormSchema>
>;

/** Per-answer character ceiling, shared by the counter and the validation. */
export declare const ACTIVITY_FEEDBACK_ANSWER_LIMIT: number;
export interface ActivityTagGroup {
  name: string;
  tags: readonly string[];
}

/** Business tags, distinct from the organizational category axis. */
export declare const ACTIVITY_TAG_GROUPS: readonly ActivityTagGroup[];

export declare function activityTagGroup(tag: string | null | undefined): ActivityTagGroup | undefined;

/** The two templates an administrator may pick; 'ihl' is tag-derived only. */
export declare const ACTIVITY_FEEDBACK_CHOICES: readonly string[];

/** A configured choice wins; otherwise 青年参与 tags imply the IHL form. */
export declare function activityFeedbackTemplate(
  tag: string | null | undefined,
  configured: string | null | undefined,
): string | null;
