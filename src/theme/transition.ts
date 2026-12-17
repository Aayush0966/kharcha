// Native colour transitions can reverse in place on a second tap. React
// commits the new palette once, without updating the whole tree per frame.
export const THEME_MS = 540;
const timing = { transitionDuration: THEME_MS, transitionTimingFunction: 'ease-in-out' as const };
export const surfaceTransition = {
  ...timing,
  transitionProperty: ['backgroundColor', 'borderColor'] as ('backgroundColor' | 'borderColor')[],
};
export const inkTransition = { ...timing, transitionProperty: 'color' as const };
export const fadeTransition = { ...timing, transitionProperty: 'opacity' as const };
