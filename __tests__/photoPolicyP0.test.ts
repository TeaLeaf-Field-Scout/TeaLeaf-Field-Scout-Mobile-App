/** @format */
// The SHIPPED photo policy (P0_SINGLE_PHOTO = true) as the capture flow reads it. jest.setup.js mocks the 5-10 values for the older UI
// suites; this file unmocks them so the real one-photo rule is exercised.
jest.unmock('../src/app/config/photoPolicy');

import { OBSERVATION_MAX_PHOTOS, OBSERVATION_MIN_PHOTOS, P0_SINGLE_PHOTO, TASK_PHOTO_CAP, missingPhotos, photoRequirementFor } from '../src/app/config/photoPolicy';
import { buildCreateBody } from '../src/services/api/pendingSubmissionRequest';

it('the capture flow requires exactly one photo; a task cap is unchanged', () => {
  expect(P0_SINGLE_PHOTO).toBe(true);
  expect([OBSERVATION_MIN_PHOTOS, OBSERVATION_MAX_PHOTOS]).toEqual([1, 1]);
  expect(photoRequirementFor()).toEqual({ min: 1, max: 1 });
  expect(missingPhotos(0)).toBe(1);
  expect(missingPhotos(1)).toBe(0);
  expect(TASK_PHOTO_CAP).toBe(10);
});

it('the create mapper refuses any other count whatever the switch says (the backend rejects it)', () => {
  const two = { locationEvidence: { latitude: 1, longitude: 1, accuracyMeters: 1, obtainedAt: 1, source: 'device' }, photos: { camera: { kind: 'ready' }, items: [{ id: 'a', uri: 'u' }, { id: 'b', uri: 'v' }] }, details: {} } as never;
  const r = buildCreateBody({ session: two, scope: { estateId: '0a1b2c3d-1111-4222-8333-444455556666', divisionId: '0a1b2c3d-7777-4888-9999-aaaabbbbcccc' }, photo: { clientImageId: 'c2a4e6f8-1b3d-4f5a-9c7e-2d4f6a8b0c1e', sizeBytes: 1, sha256: 'ab'.repeat(32) }, now: new Date(0) });
  expect(r).toEqual({ ok: false, reason: 'photoCount' });
});
