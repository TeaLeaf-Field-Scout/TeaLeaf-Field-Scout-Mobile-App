module.exports = {
  root: true,
  extends: '@react-native',
  overrides: [
    {
      // Jest globals (jest, describe, test, expect, ...) for test and setup files.
      files: ['jest.setup.js', '__tests__/**/*.{js,ts,tsx}'],
      env: { jest: true },
    },
  ],
};
