import type { MetricId, Range } from '../data/server';
import { store } from '../ui/store';

/** What the overview is showing. It stays as it was left while other pages are visited. */
export const seen = store<{ server: number; metric: MetricId; range: Range; reveal: boolean }>({
  server: 0,
  metric: 'net',
  range: 'live',
  reveal: false,
});
