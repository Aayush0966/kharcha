import type { ReactNode } from 'react';
import { View } from 'react-native';
import Animated from 'react-native-reanimated';

import { useMotion } from '../theme/motion';
import { space } from '../theme/tokens';
import { Screen } from './Screen';

export function SummaryPage({ header, summary, children, testID }: {
  header: ReactNode;
  summary: ReactNode;
  children: ReactNode;
  testID?: string;
}) {
  const m = useMotion();
  return (
    <Screen header={<View style={{ minHeight: 68, justifyContent: 'center' }}>{header}</View>} testID={testID}>
      {summary && <Animated.View entering={m.rise()} style={{ marginTop: space.sm }}>{summary}</Animated.View>}
      {children}
    </Screen>
  );
}
