import { Stack } from 'expo-router';

import { useTheme } from '../theme/ThemeProvider';
import { SnackbarProvider } from '../ui/Snackbar';
import { AppStateProvider, useAppState } from './AppState';
import { LedgerProvider, type LedgerBackend } from './LedgerProvider';
import { NotificationProvider } from './NotificationProvider';
import { ShareReceiptWatcher } from './ShareReceiptWatcher';
import { SmsProvider } from './SmsProvider';
import { WidgetSync } from './WidgetSync';

function Navigator() {
  const { palette, reducedMotion } = useTheme();
  const { onboarded } = useAppState();
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: palette.paper },
        // Material shared-axis style; a plain fade when motion is reduced.
        animation: reducedMotion ? 'fade' : 'slide_from_right',
        animationDuration: reducedMotion ? 120 : 280,
        // Screens under the top one stop re-rendering (theme changes, ledger reloads) until they are shown again.
        freezeOnBlur: true,
      }}
    >
      <Stack.Protected guard={onboarded}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="add" options={{ animation: reducedMotion ? 'fade' : 'slide_from_bottom' }} />
        <Stack.Screen name="transaction/[id]" />
        <Stack.Screen name="account/[id]" />
        <Stack.Screen name="account/new" />
        <Stack.Screen name="merchant/[id]" />
        <Stack.Screen name="phones" />
        <Stack.Screen name="privacy" />
        <Stack.Screen name="messages" />
        <Stack.Screen name="events" />
        <Stack.Screen name="themes" />
        <Stack.Screen name="analytics" />
        <Stack.Screen name="data" />
        <Stack.Screen name="goals/index" />
        <Stack.Screen name="goals/[id]" />
        <Stack.Screen name="goals/edit" options={{ animation: reducedMotion ? 'fade' : 'slide_from_bottom' }} />
        <Stack.Screen name="widgets" />
        <Stack.Screen name="share-receipt" options={{ animation: reducedMotion ? 'fade' : 'slide_from_bottom' }} />
      </Stack.Protected>
      <Stack.Protected guard={!onboarded}>
        <Stack.Screen name="onboarding" />
      </Stack.Protected>
    </Stack>
  );
}

/** Everything below the theme: ledger, app settings, feedback, routes. Tests mount it with an in-memory ledger. */
export function AppShell({ backend }: { backend: LedgerBackend }) {
  return (
    <LedgerProvider backend={backend}>
      <AppStateProvider>
        <SmsProvider>
          <NotificationProvider>
            <SnackbarProvider>
              <ShareReceiptWatcher />
              <WidgetSync />
              <Navigator />
            </SnackbarProvider>
          </NotificationProvider>
        </SmsProvider>
      </AppStateProvider>
    </LedgerProvider>
  );
}
