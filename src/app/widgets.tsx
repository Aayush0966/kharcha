import { Image, StyleSheet, View, type ImageSourcePropType } from 'react-native';

import Widgets, { type WidgetKind } from '../../modules/kharcha-widgets';
import { space } from '../theme/tokens';
import { Button } from '../ui/Button';
import { Screen, TopBar } from '../ui/Screen';
import { useSnack } from '../ui/Snackbar';
import { Txt } from '../ui/Text';

/** The same pictures Android shows in its widget list. */
const WIDGETS: { kind: WidgetKind; name: string; about: string; picture: ImageSourcePropType; ratio: number }[] = [
  { kind: 'budget', name: 'Budget', about: 'What is left this month. The sun sets as you spend.', ratio: 342 / 164,
    picture: require('../../modules/kharcha-widgets/android/src/main/res/drawable-nodpi/kharcha_widget_budget.webp') },
  { kind: 'goal', name: 'Savings goal', about: 'Your boat crosses the lake as you save. Pick the goal on its own page.', ratio: 342 / 164,
    picture: require('../../modules/kharcha-widgets/android/src/main/res/drawable-nodpi/kharcha_widget_goal.webp') },
  { kind: 'week', name: 'Last 7 days', about: 'What you spent each day.', ratio: 1,
    picture: require('../../modules/kharcha-widgets/android/src/main/res/drawable-nodpi/kharcha_widget_week.webp') },
  { kind: 'quick', name: 'Quick add', about: 'Add a payment in one tap.', ratio: 342 / 72,
    picture: require('../../modules/kharcha-widgets/android/src/main/res/drawable-nodpi/kharcha_widget_quick.webp') },
];

export default function WidgetsScreen() {
  const snack = useSnack();
  const add = async (kind: WidgetKind) => {
    const asked = await (Widgets?.pin(kind) ?? Promise.resolve(false)).catch(() => false);
    if (!asked) snack('Long-press your home screen, tap Widgets, then find Kharcha.');
  };
  return (
    <Screen header={<TopBar title="Home screen widgets" />} testID="widgets-screen">
      <Txt tone="inkSoft">Drag an edge to resize a widget. Hidden amounts stay hidden here too.</Txt>
      {WIDGETS.map((w) => (
        <View key={w.kind} style={styles.widget}>
          <Image source={w.picture} accessible={false} style={[styles.picture, { aspectRatio: w.ratio, width: w.ratio === 1 ? '48%' : '100%' }]} />
          <View style={styles.row}>
            <View style={styles.flex}>
              <Txt variant="bodyStrong">{w.name}</Txt>
              <Txt variant="caption" tone="inkSoft">{w.about}</Txt>
            </View>
            <Button kind="secondary" label="Add" onPress={() => void add(w.kind)} accessibilityHint={`Adds the ${w.name} widget to your home screen`} testID={`widget-add-${w.kind}`} />
          </View>
        </View>
      ))}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  widget: { marginTop: space.xl, gap: space.md },
  picture: { resizeMode: 'contain' },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
});
