import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View, type LayoutRectangle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSequence, withSpring, withTiming } from 'react-native-reanimated';

import { selectableCategory } from '../domain/categories';
import type { Account, Category, Id, Institution } from '../domain/models';
import { accountLabel } from '../features/present';
import { categoryColor } from '../theme/categoryColors';
import { useMotion } from '../theme/motion';
import { useTheme } from '../theme/ThemeProvider';
import { space } from '../theme/tokens';
import { Button } from './Button';
import { CategoryMark } from './CategoryMark';
import { Field } from './Field';
import { Tap } from './Tap';
import { Txt } from './Text';

/** Spending (or income) categories as a two-column grid of marked options. */
export function CategoryPicker({
  categories,
  kind,
  value,
  onChange,
  onCreate,
  drop,
}: {
  categories: Category[];
  kind: 'expense' | 'income';
  value: Id | null;
  onChange: (id: Id) => void;
  drop?: {
    handle: React.ReactNode;
    hover: string | null;
    measure: (id: string, rect: LayoutRectangle) => void;
  };
  onCreate?: (name: string) => Promise<{ ok: true } | { ok: false; error: string }>;
}) {
  const m = useMotion();
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const pending = useRef(false);

  if (draft !== null && onCreate) {
    const save = async () => {
      const name = draft.trim();
      if (!name || pending.current) return;
      pending.current = true;
      setSaving(true);
      try {
        const result = await onCreate(name);
        if (result.ok) setDraft(null);
        else setError(result.error);
      } finally {
        pending.current = false;
        setSaving(false);
      }
    };
    return (
      <View style={styles.categoryForm}>
        <Field
          label="Category name"
          value={draft}
          onChangeText={(name) => {
            setDraft(name);
            setError(null);
          }}
          placeholder={kind === 'expense' ? 'e.g. Bike repairs' : 'e.g. Freelance work'}
          maxLength={60}
          editable={!saving}
          error={error}
          returnKeyType="done"
          onSubmitEditing={() => void save()}
        />
        <View style={styles.categoryActions}>
          <Button label="Save category" disabled={!draft.trim()} busy={saving} onPress={() => void save()} />
          <Button kind="quiet" label="Cancel" disabled={saving} onPress={() => setDraft(null)} />
        </View>
      </View>
    );
  }

  return (
    <View>
      {onCreate ? (
        <Button kind="quiet" icon="plus" label="Create category" onPress={() => {
          setError(null);
          setDraft('');
        }} />
      ) : null}
      <Animated.View entering={m.enter} style={styles.grid} accessibilityRole="radiogroup" testID="category-picker">
        {drop?.handle}
        {categories.filter((c) => c.kind === kind && selectableCategory(c)).map((c) => (
          <CategoryCell key={c.id} category={c} measure={drop?.measure} selected={c.id === (drop?.hover ?? value)} onPress={() => onChange(c.id)} />
        ))}
      </Animated.View>
    </View>
  );
}

/** One option: the border inks in and the mark gives a small press of acknowledgement when chosen. */
function CategoryCell({ category, selected, onPress, measure }: { measure?: (id: string, rect: LayoutRectangle) => void; category: Category; selected: boolean; onPress: () => void }) {
  const { palette, look, scheme } = useTheme();
  const m = useMotion();
  const pop = useSharedValue(1);
  useEffect(() => {
    if (selected && !m.reduced) pop.set(withSequence(withTiming(1.25, m.press), withSpring(1, m.snappy)));
  }, [selected, pop, m.reduced, m.press, m.snappy]);
  const markStyle = useAnimatedStyle(() => ({ transform: [{ scale: pop.get() }] }));
  return (
    <Tap
      accessibilityRole="radio"
      accessibilityState={{ checked: selected }}
      onLayout={measure ? e => measure(category.id, e.nativeEvent.layout) : undefined}
      accessibilityLabel={category.name}
      haptics="selection"
      onPress={onPress}
      style={[
        styles.cell,
        {
          borderColor: selected ? palette.ink : palette.rule,
          backgroundColor: selected ? palette.selected : 'transparent',
          borderRadius: look.radius.control,
          borderWidth: 1,
        },
      ]}
      testID={`pick-${category.id}`}
    >
      <Animated.View style={[styles.symbol, { backgroundColor: categoryColor(category.id, scheme) + '20' }, markStyle]}>
        <CategoryMark categoryId={category.id} />
      </Animated.View>
      <Txt variant="caption" numberOfLines={2} style={styles.flex}>
        {category.name}
      </Txt>
    </Tap>
  );
}

function RadioDot({ selected }: { selected: boolean }) {
  const { palette } = useTheme();
  const m = useMotion();
  const s = useSharedValue(selected ? 1 : 0);
  useEffect(() => {
    s.set(selected ? withSpring(1, m.snappy) : withTiming(0, m.feedback));
  }, [selected, s, m.snappy, m.feedback]);
  const dot = useAnimatedStyle(() => ({ transform: [{ scale: s.get() }], opacity: s.get() > 0.01 ? 1 : 0 }));
  return (
    <View style={[styles.radio, { borderColor: selected ? palette.accent : palette.ruleStrong }]}>
      <Animated.View style={[styles.radioDot, { backgroundColor: palette.accent }, dot]} />
    </View>
  );
}

export function AccountPicker({
  accounts,
  institutions,
  value,
  onChange,
  exclude,
  label,
}: {
  accounts: Account[];
  institutions?: Map<Id, Institution>;
  value: Id | null;
  onChange: (id: Id) => void;
  exclude?: Id | null;
  label: string;
}) {
  const { palette, look } = useTheme();
  const list = accounts.filter((a) => !a.archived && a.id !== exclude);
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={styles.list}>
      {list.map((a) => {
        const selected = a.id === value;
        return (
          <Tap
            key={a.id}
            accessibilityRole="radio"
            accessibilityState={{ checked: selected }}
            haptics="selection"
            onPress={() => onChange(a.id)}
            style={[
              styles.accountRow,
              { borderColor: selected ? palette.ink : palette.rule, borderRadius: look.radius.control, backgroundColor: selected ? palette.selected : 'transparent' },
            ]}
            testID={`account-${a.id}`}
          >
            <RadioDot selected={selected} />
            <Txt variant="body" numberOfLines={1} style={styles.flex}>
              {accountLabel(a, institutions)}
            </Txt>
          </Tap>
        );
      })}
      {list.length === 0 ? (
        <Txt variant="body" tone="inkSoft">
          No other active accounts.
        </Txt>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  categoryForm: { marginBottom: space.sm },
  categoryActions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginVertical: space.sm },
  symbol: { padding: 6, borderRadius: 10 },
  cell: { width: '48%', flexDirection: 'row', alignItems: 'center', gap: space.sm, padding: space.sm, minHeight: 56 },
  list: { gap: space.sm, marginVertical: space.sm },
  accountRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, borderWidth: 1, paddingHorizontal: space.md },
  radio: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  radioDot: { width: 10, height: 10, borderRadius: 5 },
});
