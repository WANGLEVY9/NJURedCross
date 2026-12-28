export type StatusTone = 'success' | 'error' | 'warning' | 'info' | 'neutral';
export type IndicatorTone = StatusTone | 'idle' | 'accent';

export interface StatusDescriptor {
  label: string;
  tone: IndicatorTone;
  live: boolean;
}

export declare function statusTone(value: unknown): StatusTone;
export declare function statusFor(value: unknown, options?: { live?: boolean }): StatusDescriptor;