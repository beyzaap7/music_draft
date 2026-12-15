import { baseMime, formatTime, pickMimeType, validateRecording } from '@/lib/recording/media';
import { PLAN_LIMITS } from '@/lib/plans';

const MB = 1024 * 1024;
const limits = PLAN_LIMITS.free;

test('pickMimeType prefers AAC/mp4, which plays on every phone', () => {
  expect(pickMimeType(() => true)).toBe('audio/mp4;codecs=mp4a.40.2');
  expect(pickMimeType((t) => t.startsWith('audio/webm'))).toBe('audio/webm;codecs=opus');
  expect(pickMimeType((t) => t === 'audio/mp4')).toBe('audio/mp4');
  expect(pickMimeType(() => false)).toBeNull();
});

test('baseMime strips codec parameters', () => {
  expect(baseMime('audio/webm;codecs=opus')).toBe('audio/webm');
  expect(baseMime('Audio/MP4')).toBe('audio/mp4');
});

test('validateRecording enforces 25 MB, 600 s, audio formats and non-empty', () => {
  expect(validateRecording({ sizeBytes: 25 * MB, durationSec: 10, mime: 'audio/webm' }, limits)).toBeNull();
  expect(validateRecording({ sizeBytes: 25 * MB + 1, durationSec: 10, mime: 'audio/webm' }, limits)).toBe('too_large');
  expect(validateRecording({ sizeBytes: 1000, durationSec: 600, mime: 'audio/mpeg' }, limits)).toBeNull();
  expect(validateRecording({ sizeBytes: 1000, durationSec: 600.1, mime: 'audio/mpeg' }, limits)).toBe('too_long');
  expect(validateRecording({ sizeBytes: 1000, durationSec: 5, mime: 'video/mp4' }, limits)).toBe('unsupported_format');
  expect(validateRecording({ sizeBytes: 0, durationSec: 5, mime: 'audio/wav' }, limits)).toBe('empty');
  expect(validateRecording({ sizeBytes: 1000, durationSec: 5, mime: 'audio/webm;codecs=opus' }, limits)).toBeNull();
});

test('formatTime renders m:ss, flooring', () => {
  expect(formatTime(0)).toBe('0:00');
  expect(formatTime(12.9)).toBe('0:12');
  expect(formatTime(600)).toBe('10:00');
  expect(formatTime(65)).toBe('1:05');
});
