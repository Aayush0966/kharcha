import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { useTheme } from '../../theme/ThemeProvider';
import { space } from '../../theme/tokens';
import { Icon } from '../../ui/Icon';
import { Tap } from '../../ui/Tap';
import { Txt } from '../../ui/Text';

export function DetectedRow({ label, added, busy, locked, testID, editID, onAdd, onEdit }: {
  label: string;
  added: boolean;
  busy: boolean;
  locked: boolean;
  testID: string;
  editID: string;
  onAdd: () => void;
  onEdit: () => void;
}) {
  const { palette, look } = useTheme();
  return (
    <View style={styles.row}>
      <Txt variant="bodyStrong" style={styles.name}>{label}</Txt>
      {added ? (
        <View style={styles.action} testID={testID}>
          <Icon name="check" size={18} color={palette.income} />
          <Txt variant="label" tone="income">Added</Txt>
        </View>
      ) : (
        <>
          <Tap accessibilityRole="button" accessibilityLabel={'Add ' + label}
            accessibilityState={{ disabled: locked, busy }} disabled={locked} testID={testID}
            haptics="light" onPress={onAdd}
            style={[styles.action, { backgroundColor: palette.accent, borderRadius: look.radius.control }]}>
            {busy ? <ActivityIndicator color={palette.onAccent} /> : <Icon name="plus" size={17} color={palette.onAccent} />}
            <Txt variant="label" tone="onAccent">Add</Txt>
          </Tap>
          <Tap accessibilityRole="button" accessibilityLabel={'Edit ' + label} disabled={locked}
            style={[styles.edit, { backgroundColor: palette.sunk }]} testID={editID} onPress={onEdit}>
            <Icon name="edit" size={18} color={palette.inkSoft} />
          </Tap>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  name: { flex: 1 },
  action: { flexDirection: 'row', alignItems: 'center', gap: space.xs, minHeight: 48, paddingHorizontal: space.md },
  edit: { width: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
});
