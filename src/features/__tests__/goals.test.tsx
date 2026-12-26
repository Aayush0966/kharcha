import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import GoalScreen from '../../app/goals/[id]';
import EditGoalScreen from '../../app/goals/edit';
import GoalsScreen from '../../app/goals/index';
import type { EngineContext } from '../../engine/context';
import { listGoals, moveGoalMoney, saveGoal } from '../../services/goals';
import { LedgerProvider } from '../../state/LedgerProvider';
import { migrate } from '../../storage/migrations';
import { NodeSqliteDriver } from '../../storage/testing/nodeSqliteDriver';
import { ThemeProvider } from '../../theme/ThemeProvider';
import { SnackbarProvider } from '../../ui/Snackbar';

let mockParams: { id?: string } = {};
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), back: jest.fn(), replace: jest.fn(), dismissTo: jest.fn(), canGoBack: () => true },
  useLocalSearchParams: () => mockParams,
}));
jest.mock('../../../modules/kharcha-sms-parser', () => ({ __esModule: true, default: null }));
jest.mock('react-native-worklets', () => ({ scheduleOnRN: jest.fn() }));
jest.mock('react-native-reanimated', () => {
  const rn = jest.requireActual('react-native');
  const animation = { duration: () => animation, easing: () => animation, withInitialValues: () => animation, delay: () => animation };
  return {
    __esModule: true, default: { View: rn.View, Text: rn.Text, createAnimatedComponent: (c: unknown) => c },
    Easing: rn.Easing, ReduceMotion: {}, FadeIn: animation, FadeInDown: animation, FadeOut: animation, SlideInDown: animation,
    SlideOutDown: animation, FadeInLeft: animation, FadeInRight: animation, FadeOutRight: animation, LinearTransition: animation,
    useSharedValue: (initial: number) => ({ get: () => initial, set: () => {} }),
    useAnimatedStyle: () => ({}), useAnimatedProps: () => ({}), withSequence: jest.fn(), withDelay: jest.fn(), withTiming: jest.fn(),
    withRepeat: jest.fn(), withSpring: jest.fn(),
  };
});

let ctx: EngineContext;
beforeEach(async () => {
  const db = NodeSqliteDriver.open();
  await migrate(db);
  let n = 0;
  ctx = { db, newId: () => `g-${++n}`, now: () => Date.now() };
  mockParams = {};
});
afterEach(async () => ctx.db.close());

const show = (page: React.ReactNode) => render(
  <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
    <ThemeProvider>
      <LedgerProvider backend={{ open: async () => ctx, erase: async () => {}, canEraseAfter: () => false }}>
        <SnackbarProvider>{page}</SnackbarProvider>
      </LedgerProvider>
    </ThemeProvider>
  </SafeAreaProvider>,
);

test('creates a goal, and explains what is missing first', async () => {
  await show(<EditGoalScreen />);
  await fireEvent.press(await screen.findByTestId('goal-form-save'));
  expect(await screen.findByText('Give it a name')).toBeTruthy();
  await fireEvent.changeText(screen.getByTestId('goal-name'), 'New phone');
  await fireEvent.changeText(screen.getByTestId('goal-target'), '30,000');
  await fireEvent.press(screen.getByTestId('goal-form-save'));
  await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/goals/g-1'));
  expect(await listGoals(ctx)).toEqual([expect.objectContaining({ name: 'New phone', targetMinor: 3_000_000, dueAt: null })]);
});

test('puts money aside and refuses to take out more than there is', async () => {
  const id = await saveGoal(ctx, { name: 'Trip', targetMinor: 2_500_000, dueAt: null });
  mockParams = { id };
  await show(<GoalScreen />);
  await fireEvent.press(await screen.findByTestId('goal-in'));
  await fireEvent.changeText(screen.getByTestId('goal-amount'), '9,000');
  await fireEvent.press(screen.getByTestId('goal-save'));
  expect(await screen.findByText('36%')).toBeTruthy();
  await fireEvent.press(screen.getByTestId('goal-out'));
  await fireEvent.changeText(screen.getByTestId('goal-amount'), '9,001');
  await fireEvent.press(screen.getByTestId('goal-save'));
  expect(await screen.findByText('That is more than you have put aside.')).toBeTruthy();
  expect((await listGoals(ctx))[0]!.savedMinor).toBe(900_000);
});

test('lists every goal with the total put aside', async () => {
  for (const [name, saved] of [['Laptop', 7_800_000], ['Trip', 900_000]] as const) {
    await moveGoalMoney(ctx, await saveGoal(ctx, { name, targetMinor: 12_000_000, dueAt: null }), saved);
  }
  await show(<GoalsScreen />);
  expect(await screen.findByText('Rs 87,000')).toBeTruthy();
  expect(screen.getByText('Rs 78,000 of 1,20,000')).toBeTruthy();
  expect(screen.getByText('65%')).toBeTruthy();
});
