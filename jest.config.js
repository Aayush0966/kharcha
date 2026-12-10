/**
 * Two projects:
 * - `core`: domain, storage, engine, visual geometry and parser-contract
 *   tests. Plain Node environment; storage tests run real migrations
 *   against node:sqlite.
 * - `app`: React Native screens and components through the jest-expo
 *   preset, with native animation and Gesture Handler mocks. Screen
 *   tests use an in-memory node:sqlite ledger, never the device database.
 */
module.exports = {
  projects: [
    {
      displayName: 'core',
      testEnvironment: 'node',
      roots: ['<rootDir>/src', '<rootDir>/modules', '<rootDir>/plugins'],
      testMatch: ['**/__tests__/**/*.test.ts'],
      transform: { '^.+\\.[jt]sx?$': 'babel-jest' },
      modulePathIgnorePatterns: ['<rootDir>/modules/kharcha-sms-parser/parser-core/build'],
    },
    {
      displayName: 'app',
      preset: 'jest-expo',
      roots: ['<rootDir>/src'],
      testMatch: ['**/__tests__/**/*.test.tsx'],
      setupFiles: ['react-native-gesture-handler/jestSetup.js'],
      setupFilesAfterEnv: ['<rootDir>/jest.setup.app.js'],
    },
  ],
};
