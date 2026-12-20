import { StyleSheet } from 'react-native';

import { useAmountVisibility } from '../state/amountVisibility';
import { useTheme } from '../theme/ThemeProvider';
import { Icon } from './Icon';
import { useSnack } from './Snackbar';
import { Tap } from './Tap';
import { Txt } from './Text';

/**
 * A balance label with the eye that hides or shows amounts across the app.
 * The choice is saved, so it holds after a restart. Activity always shows amounts.
 */
export function AmountsToggle({ label, testID }: { label: string; testID?: string }) {
  const { palette } = useTheme();
  const { hidden, setHidden } = useAmountVisibility();
  const snack = useSnack();
  return (
    <Tap
      accessibilityRole="button"
      accessibilityLabel={hidden ? 'Show amounts' : 'Hide amounts'}
      accessibilityHint={hidden ? 'Shows amounts across the app' : 'Hides amounts everywhere except Activity'}
      onPress={() => void setHidden(!hidden).catch(() => snack('Could not save that choice'))}
      style={styles.eye}
      testID={testID ?? 'amounts-toggle'}
    >
      <Txt variant="label">{label}</Txt>
      <Icon name={hidden ? 'lock' : 'eye'} size={17} color={palette.inkSoft} />
    </Tap>
  );
}

const styles = StyleSheet.create({
  eye: { flexDirection: 'row', gap: 8, minHeight: 38, alignItems: 'center', alignSelf: 'flex-start' },
});
