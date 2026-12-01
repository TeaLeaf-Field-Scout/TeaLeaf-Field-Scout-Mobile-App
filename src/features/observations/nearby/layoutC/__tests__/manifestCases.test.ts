import { manifestCases, runManifestCase } from '../../testing/fixtures';
import type { ManifestCase } from '../../testing/fixtures';

describe('the 51 synthetic manifest cases', () => {
  test('the fixture holds 51 cases: the 40 of rev2.1 first, then M53..M57 (X06) and M60..M65 (X07)', () => {
    expect(manifestCases).toHaveLength(51);
    expect(manifestCases.slice(40).map(c => c.id.slice(0, 3))).toEqual(['M53', 'M54', 'M55', 'M56', 'M57', 'M60', 'M61', 'M62', 'M63', 'M64', 'M65']);
    expect(new Set(manifestCases.map(c => c.id)).size).toBe(51);
  });

  test.each(manifestCases.map(item => [item.id, item] as [string, ManifestCase]))('%s', async (_id, item) => {
    const outcome = await runManifestCase(item);
    const expected = item.expected;
    if (expected.outcome === 'reject') {
      expect(outcome).toEqual({ kind: 'reject', code: expected.errorCode });
    } else if (expected.outcome === 'accept') {
      // a plain manifest is accepted; a manifest used with a cell yields records, or an empty cell when it holds none
      expect(['accept', 'records', 'empty']).toContain(outcome.kind);
    } else {
      expect(outcome.kind).toBe(expected.outcome);
    }
  });

  test('X06: an unlisted key expects 0 records', async () => {
    const byId = (id: string): ManifestCase => manifestCases.find(c => c.id.startsWith(id)) as ManifestCase;
    expect(await runManifestCase(byId('M53'))).toEqual({ kind: 'reject', code: 'COUNT_MISMATCH' });
    expect((await runManifestCase(byId('M54'))).kind).toBe('empty');
    expect(await runManifestCase(byId('M55'))).toEqual({ kind: 'reject', code: 'COUNT_MISMATCH' });
    expect((await runManifestCase(byId('M56'))).kind).toBe('unavailable');
    expect((await runManifestCase(byId('M57'))).kind).toBe('empty');
  });

  test('X07: unknown fields are rejected at the top level, in roles and in idMaskBits; provenance is free-form', async () => {
    const byId = (id: string): ManifestCase => manifestCases.find(c => c.id.startsWith(id)) as ManifestCase;
    for (const id of ['M22', 'M60', 'M61', 'M62', 'M63', 'M65']) {
      expect(await runManifestCase(byId(id))).toEqual({ kind: 'reject', code: 'INVALID_MANIFEST' });
    }
    expect((await runManifestCase(byId('M64'))).kind).toBe('accept');
  });

  test('the version is checked before any other field (M43)', async () => {
    const item = manifestCases.find(c => c.id.startsWith('M43')) as ManifestCase;
    expect(await runManifestCase(item)).toEqual({ kind: 'reject', code: 'UNSUPPORTED_VERSION' });
  });
});
