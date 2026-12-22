/** @format */
import { emptyDetails } from '../src/features/observations/capture/stepDetails';
import type { DetailsDraft } from '../src/features/observations/capture/stepDetails';
import { buildCreateBody, formatCapturedAt } from '../src/services/api/pendingSubmissionRequest';
import { PROVISIONAL_CATALOG_VERSION, provisionalCatalogueFields } from '../src/services/api/provisionalCatalogueMapping';
import { randomUuid } from '../src/utils/randomUuid';

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const SCOPE = { estateId: '0a1b2c3d-1111-4222-8333-444455556666', divisionId: '0a1b2c3d-7777-4888-9999-aaaabbbbcccc' };
const PHOTO = { clientImageId: 'c2a4e6f8-1b3d-4f5a-9c7e-2d4f6a8b0c1e', sizeBytes: 1234, sha256: 'ab'.repeat(32) };
// A synthetic point in the open sea.
const EVIDENCE = { latitude: 1.5, longitude: -30.5, accuracyMeters: 8.5, obtainedAt: 1, source: 'device' as const };

/** A Date whose offset is fixed (minutes WEST of UTC, as `getTimezoneOffset` reports it). */
const dateWithOffset = (iso: string, westMinutes: number) => {
  const real = new Date(iso);
  return { getTime: () => real.getTime(), getTimezoneOffset: () => westMinutes } as unknown as Date;
};

const details = (patch: Partial<DetailsDraft> = {}): DetailsDraft => ({
  ...emptyDetails(),
  suspectedIssue: 'BLISTER_BLIGHT',
  severity: 'MODERATE',
  symptoms: ['LEAF_CURL', 'SPOTS'],
  leafSurface: 'UPPER',
  spreadPattern: 'SCATTERED',
  lesionColour: 'BROWN',
  notes: 'synthetic note',
  ...patch,
});

const session = (over: Record<string, unknown> = {}) =>
  ({
    locationEvidence: EVIDENCE,
    photos: { camera: { kind: 'ready' }, items: [{ id: 'ph_x_y', uri: 'file:///synthetic/ph_x_y.jpg' }] },
    details: details(),
    ...over,
  }) as never;

const now = dateWithOffset('2026-12-20T11:11:05Z', -330);

describe('formatCapturedAt (SUBMIT-time offset, not capture-time)', () => {
  it('+05:30', () => expect(formatCapturedAt(dateWithOffset('2026-12-20T11:11:05Z', -330))).toBe('2026-12-20T16:41:05+05:30'));
  it('UTC is Z (never -00:00)', () => {
    expect(formatCapturedAt(dateWithOffset('2026-12-20T11:11:05Z', 0))).toBe('2026-12-20T11:11:05Z');
    expect(formatCapturedAt(dateWithOffset('2026-12-20T11:11:05Z', -0))).toBe('2026-12-20T11:11:05Z');
  });
  it('negative offsets, including a half hour', () => {
    expect(formatCapturedAt(dateWithOffset('2026-12-20T11:11:05Z', 300))).toBe('2026-12-20T06:11:05-05:00');
    expect(formatCapturedAt(dateWithOffset('2026-12-20T11:11:05Z', 210))).toBe('2026-12-20T07:41:05-03:30');
  });
  it('crosses the date line of the local day', () => {
    expect(formatCapturedAt(dateWithOffset('2026-12-31T23:30:00Z', -330))).toBe('2027-01-01T05:00:00+05:30');
  });
  it('matches the backend pattern and its +-840 range', () => {
    const re = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(Z|[+-](\d{2}):(\d{2}))$/;
    for (const west of [-840, -330, 0, 120, 840]) {
      expect(formatCapturedAt(dateWithOffset('2026-06-01T00:00:00Z', west))).toMatch(re);
    }
  });
});

describe('buildCreateBody', () => {
  it('builds the exact route-1 body: no clientId, no generation, one image', () => {
    const result = buildCreateBody({ session: session(), scope: SCOPE, photo: PHOTO, now });
    expect(result).toEqual({
      ok: true,
      body: {
        estateId: SCOPE.estateId,
        divisionId: SCOPE.divisionId,
        capturedAt: '2026-12-20T16:41:05+05:30',
        location: { lat: 1.5, lng: -30.5, accuracyMeters: 8.5, source: 'device' },
        catalogVersion: PROVISIONAL_CATALOG_VERSION,
        suspectedDiseaseId: 'BLISTER_BLIGHT',
        symptomIds: ['LEAF_CURL', 'SPOTS'],
        severity: 'moderate',
        details: { leafSurface: 'upper', spreadPattern: 'scattered', lesionColour: 'brown' },
        notes: 'synthetic note',
        images: [{ clientImageId: PHOTO.clientImageId, contentType: 'image/jpeg', sizeBytes: 1234, sha256: 'ab'.repeat(32) }],
      },
    });
    const keys = Object.keys((result as { body: object }).body);
    expect(keys).not.toContain('clientId');
    expect(keys).not.toContain('generation');
    expect(keys).not.toContain('expectedSubmissionVersion');
  });

  it('refuses a missing or malformed scope (the pair comes from the session only)', () => {
    expect(buildCreateBody({ session: session(), scope: null, photo: PHOTO, now })).toEqual({ ok: false, reason: 'noScope' });
    expect(buildCreateBody({ session: session(), scope: { ...SCOPE, estateId: 'EST-000002' }, photo: PHOTO, now })).toEqual({ ok: false, reason: 'noScope' });
  });

  it('refuses no location, a manual point and a fix with no accuracy (locationNotDeviceFix)', () => {
    expect(buildCreateBody({ session: session({ locationEvidence: null }), scope: SCOPE, photo: PHOTO, now })).toEqual({ ok: false, reason: 'noLocation' });
    expect(buildCreateBody({ session: session({ locationEvidence: { ...EVIDENCE, source: 'manual' } }), scope: SCOPE, photo: PHOTO, now })).toEqual({ ok: false, reason: 'locationNotDeviceFix' });
    const noAccuracy = { ...EVIDENCE, accuracyMeters: undefined };
    expect(buildCreateBody({ session: session({ locationEvidence: noAccuracy }), scope: SCOPE, photo: PHOTO, now })).toEqual({ ok: false, reason: 'locationNotDeviceFix' });
  });

  it('needs exactly one photo (the P0 submit path)', () => {
    const photo = { id: 'a', uri: 'file:///a.jpg' };
    for (const items of [[], [photo, { ...photo, id: 'b' }]]) {
      expect(buildCreateBody({ session: session({ photos: { camera: { kind: 'ready' }, items } }), scope: SCOPE, photo: PHOTO, now })).toEqual({ ok: false, reason: 'photoCount' });
    }
  });

  it('refuses bad photo facts: a non-UUID image id (ph_...), a bad hash, a zero size', () => {
    for (const bad of [{ ...PHOTO, clientImageId: 'ph_mwrhfk2d_oivh5stq' }, { ...PHOTO, sha256: 'AB'.repeat(32) }, { ...PHOTO, sizeBytes: 0 }]) {
      expect(buildCreateBody({ session: session(), scope: SCOPE, photo: bad, now })).toEqual({ ok: false, reason: 'badPhotoFacts' });
    }
  });

  it('refuses an incomplete draft (no issue or no severity)', () => {
    expect(buildCreateBody({ session: session({ details: details({ suspectedIssue: null }) }), scope: SCOPE, photo: PHOTO, now })).toEqual({ ok: false, reason: 'incomplete' });
    expect(buildCreateBody({ session: session({ details: details({ severity: null }) }), scope: SCOPE, photo: PHOTO, now })).toEqual({ ok: false, reason: 'incomplete' });
  });

  it('omits empty notes and an empty details object', () => {
    const r = buildCreateBody({ session: session({ details: details({ notes: '', leafSurface: null, spreadPattern: null, lesionColour: null }) }), scope: SCOPE, photo: PHOTO, now });
    expect(r.ok && 'notes' in r.body).toBe(false);
    expect(r.ok && 'details' in r.body).toBe(false);
  });

  it('never sends the three fields that have no DTO key', () => {
    const r = buildCreateBody({
      session: session({ details: details({ suspectedIssue: 'OTHER', suspectedIssueOther: 'secret-a', lesionColour: 'OTHER', lesionColourOther: 'secret-b', affectedAreaInput: '42' }) }),
      scope: SCOPE,
      photo: PHOTO,
      now,
    });
    const text = JSON.stringify(r);
    expect(text).not.toMatch(/secret-a|secret-b|affectedArea|suspectedIssueOther|lesionColourOther/);
    expect(JSON.stringify(r)).not.toContain('"42"');
  });

  it('its failures carry no value (no coordinate, id or text)', () => {
    const r = buildCreateBody({ session: session({ locationEvidence: { ...EVIDENCE, source: 'manual' } }), scope: SCOPE, photo: PHOTO, now });
    expect(JSON.stringify(r)).toBe('{"ok":false,"reason":"locationNotDeviceFix"}');
  });
});

describe('randomUuid is what the ids come from', () => {
  it('is a lowercase UUID v4', () => {
    (globalThis as { crypto?: unknown }).crypto ??= { getRandomValues: (b: Uint8Array) => b.map(() => Math.floor(Math.random() * 256)) };
    for (let i = 0; i < 20; i++) expect(randomUuid()).toMatch(UUID_V4);
  });
});

describe('PROVISIONAL catalogue mapping is pinned (replace it, and this test, when approved ids exist)', () => {
  it('maps exactly as ruled', () => {
    expect(provisionalCatalogueFields(details())).toEqual({
      catalogVersion: 'DEV-PROVISIONAL-0',
      suspectedDiseaseId: 'BLISTER_BLIGHT',
      symptomIds: ['LEAF_CURL', 'SPOTS'],
      severity: 'moderate',
      details: { leafSurface: 'upper', spreadPattern: 'scattered', lesionColour: 'brown' },
    });
  });
  it('returns null without an issue or a severity', () => {
    expect(provisionalCatalogueFields(details({ suspectedIssue: null }))).toBeNull();
    expect(provisionalCatalogueFields(details({ severity: null }))).toBeNull();
  });
});
