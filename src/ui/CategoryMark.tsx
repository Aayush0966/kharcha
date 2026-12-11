import Svg, { Path, Rect } from 'react-native-svg';

import { categoryColor } from '../theme/categoryColors';
import { useTheme } from '../theme/ThemeProvider';

/**
 * Category indicator: a tiny three-note stack in the category's pigment.
 * Decorative; the category name is always shown next to it.
 */
export function CategoryMark({ categoryId, size = 18 }: { categoryId: string | null; size?: number }) {
  const { scheme } = useTheme();
  const c = categoryColor(categoryId, scheme);
  return (
    <Svg width={size} height={size} viewBox="0 0 18 18" accessible={false} importantForAccessibility="no">
      <Rect x={2} y={4} width={14} height={4} rx={0.6} fill={c} />
      <Path d="M2 11h14M2 14h14" stroke={c} strokeWidth={1.6} strokeLinecap="round" />
    </Svg>
  );
}

/** Flow mark for non-spending rows: transfer arrows, income tick. */
export function FlowMark({ flow, size = 18 }: { flow: 'income' | 'internal_transfer' | 'refund' | 'excluded'; size?: number }) {
  const { palette } = useTheme();
  const c = flow === 'internal_transfer' ? palette.transfer : flow === 'excluded' ? palette.inkMuted : palette.income;
  const d =
    flow === 'internal_transfer'
      ? 'M3 6.5h11l-3-3M15 11.5H4l3 3'
      : flow === 'excluded'
        ? 'M4 9h10'
        : 'M9 15V3.5M4.5 8L9 3.5 13.5 8';
  return (
    <Svg width={size} height={size} viewBox="0 0 18 18" accessible={false} importantForAccessibility="no">
      <Path d={d} stroke={c} strokeWidth={1.6} fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}
