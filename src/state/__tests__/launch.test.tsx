import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import * as SplashScreen from 'expo-splash-screen';
import { Text } from 'react-native';

import RootLayout from '../../app/_layout';
import { LaunchContext, LaunchTarget, ReleaseLaunch } from '../launch';

const mockFirstScreen = { current: 'release' as 'release' | 'home' | 'none' };

jest.mock('expo-font', () => ({ useFonts: () => [true, null] }));
jest.mock('expo-splash-screen', () => ({ preventAutoHideAsync: jest.fn(async () => true), hideAsync: jest.fn(async () => true) }));
jest.mock('../../diagnostics/appLog', () => ({ noteAppEvent: jest.fn() }));
jest.mock('../deviceBackend', () => ({ deviceBackend: {} }));
jest.mock('../AppShell', () => {
  const { Text: T } = jest.requireActual('react-native');
  const { ReleaseLaunch: Release } = jest.requireActual('../launch');
  return { AppShell: () => (mockFirstScreen.current === 'release' ? <Release /> : <T>first screen</T>) };
});

test('the overlay hides the native launch screen only once it is drawn, then fades for a non-Home first screen', async () => {
  mockFirstScreen.current = 'release';
  await render(<RootLayout />);
  const overlay = screen.getByTestId('launch-overlay', { includeHiddenElements: true });
  expect(SplashScreen.hideAsync).not.toHaveBeenCalled();
  await act(async () => {
    fireEvent(overlay, 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: 390, height: 840 } } });
  });
  // Released already, but nothing moves until the overlay has replaced the native launch screen.
  expect(screen.getByTestId('launch-overlay', { includeHiddenElements: true })).toBeTruthy();
  await act(async () => { fireEvent(screen.getByTestId('launch-mark', { includeHiddenElements: true }), 'loadEnd'); });
  expect(SplashScreen.hideAsync).toHaveBeenCalled();
  await waitFor(() => expect(screen.queryByTestId('launch-overlay', { includeHiddenElements: true })).toBeNull(), { timeout: 3000 });
});

test('Home keeps its logo hidden until the launch mark has settled on it', async () => {
  const land = jest.fn();
  const tree = (settled: boolean) => (
    <LaunchContext.Provider value={{ land, release: jest.fn(), settled }}>
      <LaunchTarget><Text>logo</Text></LaunchTarget>
    </LaunchContext.Provider>
  );
  const view = await render(tree(false));
  expect(screen.getByTestId('launch-target').props.style).toEqual({ opacity: 0 });
  await view.rerender(tree(true));
  expect(screen.getByTestId('launch-target').props.style).toBeNull();
});

test('ReleaseLaunch tells the overlay not to wait for Home', async () => {
  const release = jest.fn();
  await render(<LaunchContext.Provider value={{ land: jest.fn(), release, settled: false }}><ReleaseLaunch /></LaunchContext.Provider>);
  expect(release).toHaveBeenCalledTimes(1);
});
