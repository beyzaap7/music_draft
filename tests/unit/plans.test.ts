import { formatMeter, PLAN_LIMITS } from '@/lib/plans';

test('free plan limits match spec', () => {
  expect(PLAN_LIMITS.free).toEqual({
    songs: 3,
    storageBytes: 500 * 1024 * 1024,
    aiPerDay: 10,
    maxRecordingBytes: 25 * 1024 * 1024,
    maxRecordingSec: 600,
  });
});

test('pro plan limits match spec', () => {
  expect(PLAN_LIMITS.pro).toMatchObject({ songs: null, storageBytes: null, aiPerDay: 100 });
});

test('formatMeter shows used/limit with units', () => {
  expect(formatMeter({ used: 2, limit: 3 }, 'count')).toBe('2/3');
  expect(formatMeter({ used: 13002342, limit: 524288000 }, 'bytes')).toBe('12.4 MB / 500 MB');
  expect(formatMeter({ used: 5, limit: null }, 'count')).toBe('5 / sınırsız');
  expect(formatMeter({ used: 0, limit: null }, 'bytes')).toBe('0.0 MB / sınırsız');
});
