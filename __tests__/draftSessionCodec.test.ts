import { buildPersistedDraft, isBlankSession, restoreDraft, snapshotKey, stagedFileNameOf } from '../src/features/observations/capture/draftSessionCodec';
import type { CaptureSession } from '../src/features/observations/capture/session';
import { emptyDetails } from '../src/features/observations/capture/stepDetails';
import type { PersistedDraft } from '../src/services/drafts/draftTypes';
import { FakeCameraFs } from '../test-utils/fakeCameraFs';
import { metaFor, photoFileOf, photoIdOf, SEA_EVIDENCE, SESSION_ID } from '../test-utils/sessionFixtures';

const fs = new FakeCameraFs();
const uriFor = (name: string) => fs.uriOf(name);
const metaStore = new Map([1, 2, 3].map(n => [photoIdOf(n), metaFor(fs, n)]));
const metadataOf = (id: string) => metaStore.get(id);

const REPORT = { outcome: 'passed', criteria: [], measurements: {}, thresholdsVersion: 'synthetic-1' };

function session(over: Partial<CaptureSession> = {}): CaptureSession {
  return {
    id: SESSION_ID,
    assignmentId: 'ASG-SYN-1',
    step: 'details',
    createdAt: 1_800_000_000_000,
    updatedAt: 1_800_000_000_500,
    location: { kind: 'located' },
    locationEvidence: SEA_EVIDENCE,
    photos: { camera: { kind: 'notInitialized' }, items: [1, 2, 3].map(n => ({ id: photoIdOf(n), uri: fs.uriOf(photoFileOf(n)) })) },
    checks: { [photoIdOf(1)]: { kind: 'completed', report: REPORT } as never, [photoIdOf(2)]: { kind: 'unavailable' } },
    reviews: { [photoIdOf(1)]: { kind: 'used' }, [photoIdOf(2)]: { kind: 'acknowledged' } },
    details: { ...emptyDetails(), suspectedIssue: null, symptoms: ['SYN_SYMPTOM_A', 'SYN_SYMPTOM_B'], notes: 'synthetic note', affectedAreaInput: '12' },
    ...over,
  };
}

const build = (s: CaptureSession) => {
  const draft = buildPersistedDraft(s, { metadataOf });
  if (!draft) throw new Error('not built');
  return draft;
};

describe('build and restore round trip', () => {
  test('a full session comes back as the same session (transient states reset)', () => {
    const original = session();
    const result = restoreDraft(build(original), uriFor);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.session).toEqual(original);
      expect(result.metadata.map(m => m.id)).toEqual([photoIdOf(1), photoIdOf(2), photoIdOf(3)]);
      expect(result.metadata[0]).toEqual(metaFor(fs, 1));
    }
  });

  test('a running location attempt is saved as "not attempted", the camera resets, a running check and its review are dropped', () => {
    const live = session({
      location: { kind: 'requesting', attemptId: 'location-attempt-7' },
      photos: { camera: { kind: 'checking' }, items: session().photos.items },
      checks: { ...session().checks, [photoIdOf(3)]: { kind: 'running' } },
      reviews: { ...session().reviews },
    });
    const restored = restoreDraft(build(live), uriFor);
    expect(restored.ok).toBe(true);
    if (restored.ok) {
      expect(restored.session.location).toEqual({ kind: 'notInitialized' });
      expect(restored.session.photos.camera).toEqual({ kind: 'notInitialized' });
      expect(restored.session.checks[photoIdOf(3)]).toBeUndefined();
      expect(Object.keys(restored.session.checks).sort()).toEqual([photoIdOf(1), photoIdOf(2)]);
    }
  });

  test('a finished failure outcome and a low-accuracy candidate are kept', () => {
    for (const location of [{ kind: 'timeout' }, { kind: 'permissionBlocked' }, { kind: 'lowAccuracy', candidate: SEA_EVIDENCE }] as const) {
      const restored = restoreDraft(build(session({ location: location as never, locationEvidence: null })), uriFor);
      expect(restored.ok && restored.session.location).toEqual(location);
    }
  });

  test('a session without an assignment and without location or photos round-trips', () => {
    const bare = session({ assignmentId: undefined, locationEvidence: null, location: { kind: 'notInitialized' }, photos: { camera: { kind: 'notInitialized' }, items: [] }, checks: {}, reviews: {}, step: 'location' });
    delete (bare as { assignmentId?: string }).assignmentId;
    const draft = build(bare);
    expect(draft.assignmentId).toBeNull();
    expect(restoreDraft(draft, uriFor)).toMatchObject({ ok: true, session: bare });
  });

  test('the rows hold file NAMES and numbers: no path, no uri, no bytes', () => {
    const draft = build(session());
    expect(JSON.stringify(draft)).not.toMatch(/file:\/\/|\/data\/|\/photos\/staging/);
    expect(draft.photos.map(p => p.fileName)).toEqual([photoFileOf(1), photoFileOf(2), photoFileOf(3)]);
    expect(draft.captureMode).toBe('specialized');
  });

  test('a photo known to be missing keeps its "missing" state across saves', () => {
    const draft = buildPersistedDraft(session(), { metadataOf, isMissing: id => id === photoIdOf(2) });
    expect(draft?.photos.map(p => p.fileState)).toEqual(['present', 'missing', 'present']);
  });

  test('the snapshot key changes exactly when the saved content changes', () => {
    const a = build(session());
    expect(snapshotKey(a)).toBe(snapshotKey(build(session())));
    expect(snapshotKey(a)).not.toBe(snapshotKey(build(session({ updatedAt: 1_800_000_000_900 }))));
    expect(snapshotKey(a)).not.toBe(snapshotKey(build(session({ step: 'validation' }))));
  });
});

describe('what cannot be saved or is not worth saving', () => {
  test('a photo whose uri is not a staged photo file stops the save (nothing is built from an unknown file)', () => {
    const odd = session({ photos: { camera: { kind: 'notInitialized' }, items: [{ id: photoIdOf(1), uri: 'file:///data/other/place/ph_s_1.jpg' }] } });
    expect(buildPersistedDraft(odd, { metadataOf })).toBeNull();
    expect(stagedFileNameOf('file:///x/photos/staging/ph_s_1.jpg')).toBe('ph_s_1.jpg');
    expect(stagedFileNameOf('file:///x/photos/staging/../evil.jpg')).toBeNull();
    expect(stagedFileNameOf('file:///x/photos/staging/a.png')).toBeNull();
  });

  test('a freshly started, untouched session is blank; any entry makes it worth saving', () => {
    const blank = session({ step: 'start', locationEvidence: null, photos: { camera: { kind: 'notInitialized' }, items: [] }, checks: {}, reviews: {}, details: emptyDetails(), location: { kind: 'notInitialized' } });
    expect(isBlankSession(blank)).toBe(true);
    expect(isBlankSession({ ...blank, step: 'location' })).toBe(false);
    expect(isBlankSession({ ...blank, details: { ...emptyDetails(), notes: 'x' } })).toBe(false);
    expect(isBlankSession({ ...blank, photos: session().photos })).toBe(false);
  });
});

describe('restore validates everything first; a draft that does not fit is unreadable, never repaired', () => {
  const tamperJson = (draft: PersistedDraft, change: (saved: Record<string, unknown>) => void): PersistedDraft => {
    const saved = JSON.parse(draft.sessionJson) as Record<string, unknown>;
    change(saved);
    return { ...draft, sessionJson: JSON.stringify(saved) };
  };
  const good = () => build(session());

  test('a newer session version is reported as such', () => {
    expect(restoreDraft({ ...good(), sessionVersion: 2 }, uriFor)).toEqual({ ok: false, reason: 'NEWER_VERSION' });
  });

  const damaged: [string, (d: PersistedDraft) => PersistedDraft][] = [
    ['JSON that does not parse', d => ({ ...d, sessionJson: '{not json' })],
    ['JSON that is not an object', d => ({ ...d, sessionJson: '[]' })],
    ['a wrong inner version', d => tamperJson(d, s => (s.v = 7))],
    ['an unknown step', d => tamperJson(d, s => (s.step = 'finish'))],
    ['a step that differs from the row', d => ({ ...d, step: 'photos' })],
    ['times out of order', d => tamperJson(d, s => (s.updatedAt = 5))],
    ['an invalid location (latitude 95)', d => tamperJson(d, s => (s.locationEvidence = { ...SEA_EVIDENCE, latitude: 95 }))],
    ['"located" with no evidence', d => tamperJson(d, s => (s.locationEvidence = null))],
    ['an unknown location outcome', d => tamperJson(d, s => (s.locationOutcome = { kind: 'teleported' }))],
    ['details missing a field', d => tamperJson(d, s => delete (s.details as Record<string, unknown>).notes)],
    ['details with a value no field accepts', d => tamperJson(d, s => ((s.details as Record<string, unknown>).notes = 'x'.repeat(501)))],
    ['photo ids that do not match the rows', d => tamperJson(d, s => (s.photoIds = [photoIdOf(3), photoIdOf(2), photoIdOf(1)]))],
    ['an assignment id that differs from the row', d => ({ ...d, assignmentId: 'ASG-OTHER' })],
    ['a photo row with no quality json', d => ({ ...d, photos: d.photos.map((p, i) => (i === 0 ? { ...p, qualityJson: null } : p)) })],
    ['a photo row with damaged quality json', d => ({ ...d, photos: d.photos.map((p, i) => (i === 0 ? { ...p, qualityJson: '{' } : p)) })],
    ['a check outcome nobody produces', d => ({ ...d, photos: d.photos.map((p, i) => (i === 0 ? { ...p, qualityJson: JSON.stringify({ v: 1, check: { kind: 'completed', report: { outcome: 'great' } } }) } : p)) })],
    ['a running check saved as a result', d => ({ ...d, photos: d.photos.map((p, i) => (i === 0 ? { ...p, qualityJson: JSON.stringify({ v: 1, check: { kind: 'running' } }) } : p)) })],
    ['a review the check does not allow', d => ({ ...d, photos: d.photos.map((p, i) => (i === 0 ? { ...p, manualCheckJson: JSON.stringify({ v: 1, review: { kind: 'overridden' } }) } : p)) })],
    ['a review with no check', d => ({ ...d, photos: d.photos.map((p, i) => (i === 2 ? { ...p, manualCheckJson: JSON.stringify({ v: 1, review: { kind: 'used' } }) } : p)) })],
    ['an orientation that does not exist', d => ({ ...d, photos: d.photos.map((p, i) => (i === 0 ? { ...p, orientation: 9 } : p)) })],
  ];
  test.each(damaged)('%s', (_name, change) => {
    expect(restoreDraft(change(good()), uriFor)).toEqual({ ok: false, reason: 'DAMAGED' });
  });
});

describe('the photo folders a draft file name may come from (DB-2 step 7)', () => {
  const WS = 'a1b2c3d4e5f60718293a4b5c6d7e8f90';
  test('a workspace photo folder is accepted like the legacy staging folder', () => {
    expect(stagedFileNameOf(`file:///x/photos/${WS}/ph_s_1.jpg`)).toBe('ph_s_1.jpg');
  });
  test('other folders, short ids, upper case and traversal are not staged photos', () => {
    for (const uri of [`file:///x/photos/${WS.slice(1)}/ph_s_1.jpg`, `file:///x/photos/${WS.toUpperCase()}/ph_s_1.jpg`, `file:///x/photos/${WS}/../ph_s_1.jpg`, `file:///x/photos/other/ph_s_1.jpg`, `file:///x/photos/${WS}/sub/ph_s_1.jpg`]) {
      expect(stagedFileNameOf(uri)).toBeNull();
    }
  });
});
