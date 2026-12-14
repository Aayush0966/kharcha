import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { space } from '../theme/tokens';
import { Rule } from './Rule';
import { Txt } from './Text';

/** Definition list set like a ledger: term on the left, value on the right, ruled. */
export function Fact({ term, value, mono, selectable, children }: { term: string; value?: string | null; mono?: boolean; selectable?: boolean; children?: ReactNode }) {
  return (
    <View>
      <View style={styles.row} accessible accessibilityLabel={value ? `${term}: ${value}` : term}>
        <Txt variant="caption" tone="inkMuted" style={styles.term}>
          {term}
        </Txt>
        <View style={styles.value}>
          {value !== undefined && value !== null ? (
            <Txt selectable={selectable} variant={mono ? 'meta' : 'body'} align="right">
              {value}
            </Txt>
          ) : null}
          {children}
        </View>
      </View>
      <Rule />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: space.md, gap: space.lg, minHeight: 48 },
  term: { width: 104 },
  value: { flex: 1, alignItems: 'flex-end' },
});
