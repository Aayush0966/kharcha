import Svg, { Path } from 'react-native-svg';

import { CATEGORY } from '../domain/categories';
import { categoryColor } from '../theme/categoryColors';
import { useTheme } from '../theme/ThemeProvider';

// A single path per symbol keeps long transaction lists inexpensive.
const marks: Record<string, string> = {
  [CATEGORY.food]: 'M5 3v5m-3-5v5q3 4 6 0V3M5 10v11M16 3q-5 6-3 11h4M17 3v18',
  [CATEGORY.groceries]: 'M3 10h18l-2 10H5ZM7 10l4-6m6 6-4-6M9 14v3m6-3v3',
  [CATEGORY.emi]: 'M4 5h16v16H4ZM4 10h16M8 3v4m8-4v4m-8 8 3 3 5-5',
  [CATEGORY.fuel]: 'M3 21h12M5 21V4h8v17M5 11h8m0 3h2q2 0 2 2v1a2 2 0 0 0 4 0V9l-4-5m1 2v4h3',
  [CATEGORY.mobileInternet]: 'M7 2h10v20H7ZM10 5h4m-3 14h2',
  [CATEGORY.rent]: 'M2 11 12 3l10 8M5 9v12h5v-7h4v7h5V9',
  [CATEGORY.shopping]: 'M5 8h14l2 13H3ZM9 10V6a3 3 0 0 1 6 0v4',
  [CATEGORY.entertainment]: 'M3 6h18v4a2 2 0 0 0 0 4v4H3v-4a2 2 0 0 0 0-4ZM15 6v3m0 3v1m0 3v2',
  [CATEGORY.family]: 'M3 8h18v4H3ZM5 12v9h14v-9M12 8v13m0-13C1 8 7-3 12 8c5-11 11 0 0 0',
  [CATEGORY.cash]: 'M2 5h20v13H2ZM9 11.5a3 3 0 1 0 6 0 3 3 0 1 0-6 0M5 9v1m14 3v1',
  [CATEGORY.otherExpense]: 'M3 5h7l2 3h9v12H3ZM7 14h.4m4 0h.4m4 0h.4',
  [CATEGORY.salary]: 'M3 8h18v12H3ZM8 8V4h8v4M3 12l9 2 9-2m-9 1v3',
  [CATEGORY.interest]: 'M4 20 20 4M4 7a3 3 0 1 0 6 0 3 3 0 1 0-6 0M14 17a3 3 0 1 0 6 0 3 3 0 1 0-6 0',
};
const tag = 'M3 3h9l10 10-9 9L3 12ZM8 8h.5';

export function CategoryMark({ categoryId, size = 20 }: { categoryId: string | null; size?: number }) {
  const { scheme } = useTheme();
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" accessible={false} importantForAccessibility="no">
      <Path d={marks[categoryId ?? ''] ?? tag} fill="none" stroke={categoryColor(categoryId, scheme)}
        strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" />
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
