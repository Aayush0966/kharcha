/* global jest */
/* Test setup for React Native component tests. */
// Native animation is unavailable in Jest. Formatting tests still execute the real worklet.
jest.mock('react-native-reanimated', () => ({
  __esModule: true,
  Easing: jest.requireActual('react-native').Easing,
  default: { View: jest.requireActual('react-native').View, Text: jest.requireActual('react-native').Text, createAnimatedComponent: (component) => component },
}));

// Haptics have no meaning in tests.
jest.mock('expo-haptics', () => ({
  selectionAsync: jest.fn(() => Promise.resolve()),
  impactAsync: jest.fn(() => Promise.resolve()),
  notificationAsync: jest.fn(() => Promise.resolve()),
  ImpactFeedbackStyle: { Light: 'light' },
  NotificationFeedbackType: { Success: 'success' },
}));
