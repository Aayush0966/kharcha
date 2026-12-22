import { act, render, screen } from '@testing-library/react-native';
import * as SplashScreen from 'expo-splash-screen';
import { AccessibilityInfo } from 'react-native';

import RootLayout from '../../app/_layout';
import { motion } from '../../theme/tokens';

let mockReady = true;

jest.mock('expo-font', () => ({ useFonts: () => [true, null] }));
jest.mock('expo-splash-screen', () => ({
  preventAutoHideAsync: jest.fn(async () => true),
  setOptions: jest.fn(),
  hideAsync: jest.fn(async () => undefined),
}));
jest.mock('../../diagnostics/appLog', () => ({ noteAppEvent: jest.fn() }));
jest.mock('../deviceBackend', () => ({ deviceBackend: {} }));
jest.mock('../AppShell', () => {
  const { Text } = jest.requireActual('react-native');
  const { ReleaseLaunch } = jest.requireActual('../launch');
  return { AppShell: () => mockReady ? <><ReleaseLaunch /><Text>Home</Text></> : null };
});

beforeEach(() => {
  jest.clearAllMocks();
  mockReady = false;
});

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

test('the native K stays until the first screen mounts and fades without a second logo', async () => {
  const view = await render(<RootLayout />);
  expect(SplashScreen.hideAsync).not.toHaveBeenCalled();
  mockReady = true;
  await view.rerender(<RootLayout />);
  expect(screen.getByText('Home')).toBeTruthy();
  expect(screen.queryByTestId('launch-overlay', { includeHiddenElements: true })).toBeNull();
  expect(SplashScreen.setOptions).toHaveBeenCalledWith({ fade: true, duration: motion.state });
  expect(SplashScreen.hideAsync).toHaveBeenCalledTimes(1);
});

test('reduced motion skips the fade', async () => {
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
  const view = await render(<RootLayout />);
  mockReady = true;
  await view.rerender(<RootLayout />);
  expect(SplashScreen.setOptions).toHaveBeenCalledWith({ fade: false, duration: 0 });
  expect(SplashScreen.hideAsync).toHaveBeenCalledTimes(1);
});

test('a stalled launch releases once, even if the first screen arrives late', async () => {
  jest.useFakeTimers();
  const view = await render(<RootLayout />);
  await act(async () => { jest.advanceTimersByTime(4000); });
  expect(SplashScreen.hideAsync).toHaveBeenCalledTimes(1);
  mockReady = true;
  await view.rerender(<RootLayout />);
  expect(SplashScreen.hideAsync).toHaveBeenCalledTimes(1);
});
