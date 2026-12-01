import en from '../src/i18n/locales/en.json';
import si from '../src/i18n/locales/si.json';
import ta from '../src/i18n/locales/ta.json';

type Tree = { [key: string]: string | Tree };

function leaves(tree: Tree, prefix = ''): Map<string, string> {
  const out = new Map<string, string>();
  for (const [key, value] of Object.entries(tree)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (typeof value === 'string') {
      out.set(path, value);
    } else {
      leaves(value, path).forEach((v, k) => out.set(k, v));
    }
  }
  return out;
}

const placeholders = (text: string) => (text.match(/\{\{\s*\w+\s*\}\}/g) ?? []).map(p => p.replace(/\s/g, '')).sort();

describe('locale parity (English is the reference)', () => {
  const reference = leaves(en as Tree);

  test.each([
    ['Sinhala', si],
    ['Tamil', ta],
  ])('%s has every English key, no extras, and no empty text', (_name, locale) => {
    const target = leaves(locale as Tree);
    expect([...reference.keys()].filter(k => !target.has(k))).toEqual([]);
    expect([...target.keys()].filter(k => !reference.has(k))).toEqual([]);
    expect([...target.entries()].filter(([, v]) => v.trim() === '').map(([k]) => k)).toEqual([]);
  });

  test.each([
    ['Sinhala', si],
    ['Tamil', ta],
  ])('%s keeps the same interpolation placeholders as English', (_name, locale) => {
    const target = leaves(locale as Tree);
    const mismatched = [...reference.entries()]
      .filter(([k, v]) => target.has(k) && placeholders(v).join() !== placeholders(target.get(k) as string).join())
      .map(([k]) => k);
    expect(mismatched).toEqual([]);
  });
});
