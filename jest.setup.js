// SafeAreaProvider renders nothing in Jest until native insets arrive.
// Use the library's official mock.
jest.mock('react-native-safe-area-context', () =>
  require('react-native-safe-area-context/jest/mock').default,
);

// AsyncStorage (language preference only) has no native module in Jest. Use the library's official in-memory mock.
jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

// PHOTO POLICY FOR THE EXISTING UI SUITES (mobile P0 slice 3). The shipped rule is `P0_SINGLE_PHOTO = true` (exactly 1 photo, because
// the P0 Capture API accepts no other count). The capture, camera and corrections suites were written for the 5-10 rule and test UI
// behaviour that needs several photos, so they run with the 5-10 values of the switch's `false` position. The shipped value is tested
// directly in `__tests__/photoPolicySwitch.test.ts` and `__tests__/photoPolicyP0.test.tsx` (which unmocks this). Delete this block
// when the 5-10 rule is restored or those suites are rewritten for one photo.
jest.mock('./src/app/config/photoPolicy', () => {
  const actual = jest.requireActual('./src/app/config/photoPolicy');
  const requirement = { min: 5, max: 10 };
  return {
    ...actual,
    OBSERVATION_MIN_PHOTOS: 5,
    OBSERVATION_MAX_PHOTOS: 10,
    photoRequirementFor: () => ({ ...requirement }),
    missingPhotos: count => Math.max(0, requirement.min - count),
  };
});

// Mobile P0 Submit slice: the older Review tests describe the Review step WITHOUT the real Submit action, so it is off by default in
// Jest. The Submit tests turn it on with `isSubmitAvailable.mockReturnValue(true)`.
jest.mock('./src/features/observations/submit/submitGate', () => ({
  isSubmitAvailable: jest.fn(() => false),
}));
