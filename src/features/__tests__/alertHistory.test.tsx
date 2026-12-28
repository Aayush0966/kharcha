import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Alert, type AlertButton } from 'react-native';

import { ThemeProvider } from '../../theme/ThemeProvider';
import { AlertHistory } from '../AlertHistory';

const mockCollect = jest.fn(async (_on: boolean) => undefined);
let mockHealth: Record<string, unknown> | null;
jest.mock('../CaptureHealth', () => ({ useCaptureHealth: () => ({ health: mockHealth }) }));
jest.mock('../../parser/native', () => ({
  setNativeSampleCollection: (on: boolean) => mockCollect(on),
  recoverNativeCapture: async () => undefined,
}));
jest.mock('../../state/LedgerProvider', () => ({ useLedger: () => ({ ctx: {} }) }));
jest.mock('../../ui/Snackbar', () => ({ useSnack: () => jest.fn() }));
jest.mock('../../import/deviceFiles', () => ({}));

jest.mock('react-native-reanimated', () => {
  const rn = jest.requireActual('react-native');
  const animation = { duration: () => animation, easing: () => animation, withInitialValues: () => animation, delay: () => animation };
  return {
    __esModule: true, default: { View: rn.View, Text: rn.Text, createAnimatedComponent: (c: unknown) => c },
    Easing: rn.Easing, ReduceMotion: {}, FadeIn: animation, FadeInDown: animation, FadeOut: animation,
    SlideInDown: animation, SlideOutDown: animation, FadeInLeft: animation, FadeInRight: animation, FadeOutRight: animation, LinearTransition: animation,
    useSharedValue: (initial: number) => ({ get: () => initial, set: () => {} }),
    useAnimatedStyle: () => ({}), useAnimatedProps: () => ({}), withSequence: jest.fn(), withDelay: jest.fn(), withTiming: jest.fn(), withRepeat: jest.fn(), withSpring: jest.fn(),
  };
});

const show = () => render(<ThemeProvider><AlertHistory /></ThemeProvider>);
beforeEach(() => {
  mockCollect.mockClear();
  mockHealth = { total: 42, archived: 36, review: 1, samples: 5, collectSamples: false };
});

test('shows how many alerts are saved, not only the ones waiting', async () => {
  await show();
  expect(screen.getByText('42')).toBeTruthy();
  expect(screen.getByText('36')).toBeTruthy();
});

test('saving from every bank and app starts only after the user confirms', async () => {
  const ask = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  await show();
  await fireEvent(screen.getByTestId('collect-samples'), 'valueChange', true);
  expect(mockCollect).not.toHaveBeenCalled();
  const buttons = ask.mock.calls[0]![2] as AlertButton[];
  await act(async () => buttons.find((b) => b.text === 'Turn on')!.onPress!());
  expect(mockCollect).toHaveBeenCalledWith(true);
});

test('builds without saved history show nothing', async () => {
  mockHealth = { archived: 0, review: 0 };
  await show();
  expect(screen.queryByText('Alert history')).toBeNull();
});
