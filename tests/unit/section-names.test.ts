import { sectionNames } from '@/lib/section-names';

const s = (kind: string, label: string | null = null) => ({ kind, label });

test('names come from the kind; only repeated kinds are numbered', () => {
  expect(sectionNames([s('intro'), s('verse'), s('chorus'), s('verse')])).toEqual(['Giriş', 'Verse 1', 'Nakarat', 'Verse 2']);
});

test('a stored label wins and does not count toward the numbering', () => {
  expect(sectionNames([s('verse', 'Sessiz kıta'), s('verse')])).toEqual(['Sessiz kıta', 'Verse']);
});
