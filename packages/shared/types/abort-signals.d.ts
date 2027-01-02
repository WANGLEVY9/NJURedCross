export declare function combineSignals(signals: readonly (AbortSignal | null | undefined)[]): AbortSignal;
export declare function downloadBudget(caller?: AbortSignal | null, onProgress?: () => void): {
  signal: AbortSignal;
  progress: () => void;
  read: (response: Response) => Promise<Blob>;
  dispose: () => void;
};