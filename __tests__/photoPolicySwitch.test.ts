/** @format */
// P0_SINGLE_PHOTO is ONE switch: true = exactly 1 photo (the P0 Capture API), false = the 5-10 rule. Both positions are checked.
const actual = jest.requireActual('../src/app/config/photoPolicy') as typeof import('../src/app/config/photoPolicy');

it.each([
  [true, 1, 1],
  [false, 5, 10],
])('P0_SINGLE_PHOTO = %s gives %i..%i photos', (single, min, max) => {
  expect(actual.photoLimitsFor(single)).toEqual({ min, max });
});

it('the shipped constants follow the switch, and TASK_PHOTO_CAP stays 10', () => {
  expect(actual.P0_SINGLE_PHOTO).toBe(true); // compat item 14: the one-photo rule replaces 5-10 for now
  expect([actual.OBSERVATION_MIN_PHOTOS, actual.OBSERVATION_MAX_PHOTOS]).toEqual([1, 1]);
  expect(actual.photoRequirementFor()).toEqual({ min: 1, max: 1 });
  expect(actual.TASK_PHOTO_CAP).toBe(10);
});
