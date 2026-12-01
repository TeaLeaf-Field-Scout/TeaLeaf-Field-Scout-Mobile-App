module.exports = {
  preset: '@react-native/jest-preset',
  setupFiles: ['<rootDir>/jest.setup.js'],
  // 15 s: the first (cold) render of a heavy screen can pass 5 s when the machine is busy (see docs/TESTING.md).
  testTimeout: 15000,
  // The RN Jest resolver ignores package `exports`, so map Lucide's per-icon
  // entry points (`lucide-react-native/icons/<name>`) to their CommonJS files.
  moduleNameMapper: {
    '^lucide-react-native/icons/(.*)$':
      '<rootDir>/node_modules/lucide-react-native/dist/cjs/icons/$1.js',
  },
  // React Navigation and react-native-screens ship ESM builds that Jest must
  // transform, in addition to the packages the RN preset already transforms.
  transformIgnorePatterns: [
    'node_modules/(?!((jest-)?react-native|@react-native(-community)?|@react-navigation|react-native-screens|react-native-safe-area-context)/)',
  ],
};
