import { PLAN_LIMITS } from '@/lib/plans';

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
