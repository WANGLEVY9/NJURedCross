export interface SubmissionDraftFields {
  kind: string;
  title: string;
  content: string;
  designTitle: string;
  designCategory: string;
  designContent: string;
  penName: string;
  articleCategory: string;
  center: string;
  activity: string;
}

export type SubmitDraft = Partial<SubmissionDraftFields>;

export function createSubmissionDraft(): {
  load(): SubmitDraft | null;
  schedule(read: () => SubmissionDraftFields): void;
  flush(): void;
  cancel(): void;
  clear(): void;
};
