import { safeNext } from '@/lib/safe-next';

const origin = 'https://app.example.com';
const resolves = (next: string) => new URL(safeNext(next, origin), origin).origin;

describe('safeNext', () => {
  it('keeps same-site paths', () => {
    expect(safeNext('/invite/abc?x=1', origin)).toBe('/invite/abc?x=1');
    expect(safeNext('https://app.example.com/t/1', origin)).toBe('/t/1');
  });
  it('falls back to / for empty or foreign targets', () => {
    expect(safeNext(null, origin)).toBe('/');
    expect(safeNext('https://evil.com/x', origin)).toBe('/');
  });
  it.each(['//evil.com', '/\\evil.com', '/\t/evil.com', '/\n/evil.com', 'https://app.example.com//evil.com'])(
    'never leaves the site for %j',
    (next) => {
      expect(resolves(next)).toBe(origin);
    },
  );
});
