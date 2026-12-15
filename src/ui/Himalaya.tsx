import { View } from 'react-native';
import Svg, { Circle, G, Path } from 'react-native-svg';

import { useTheme } from '../theme/ThemeProvider';

/** A local, scalable landscape. Keep the left edge open for the title. */
export function Himalaya({ scene }: { scene: 'Overview' | 'Activity' | 'Review' | 'Accounts' | 'Settings' }) {
  const { palette } = useTheme();
  const wide = scene === 'Overview';
  const night = scene === 'Settings';
  const lake = scene === 'Accounts';
  const sun = scene === 'Review' ? '#FF896D' : night ? '#C8C4FF' : '#FFCE69';
  const ridge = scene === 'Activity' ? '#9564AE' : lake ? '#418CC1' : '#397B83';
  return (
    <View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={wide ? { height: 72, marginHorizontal: -24 } : { width: '32%', height: 52 }}
    >
      <Svg width="100%" height="100%" viewBox={wide ? '0 0 360 80' : '160 0 200 80'} preserveAspectRatio={wide ? 'none' : 'xMaxYMid meet'}>
        <Circle cx={night ? 230 : 290} cy={32} r={26} fill={sun} />
        {night && <Circle cx={239} cy={24} r={23} fill={palette.paper} />}
        <Path d="M0 56L42 29L65 42L102 12L166 59L210 26L227 36L256 9L299 46L334 22L360 41V80H0Z" fill="#93B4D6" />
        <Path d="M78 32L102 12L135 36L111 27L106 35L96 23Z M232 31L256 9L282 31L260 23L254 30L248 22Z M316 34L334 22L350 34L333 29Z" fill="#FFFAEF" />
        <Path d="M0 42Q31 38 88 61T195 57T285 55Q321 68 360 34V80H0Z" fill={ridge} />
        <Path d="M0 72Q50 42 112 65T232 64T360 66V80H0Z" fill={lake ? '#66CBC8' : '#174B58'} />
        {lake ? (
          <Path d="M238 68h36m-16 6h31m-85 0h12m94-6h25" stroke="#FFF2BF" strokeWidth={2} />
        ) : (
          <G fill="#143749">
            {[178, 190, 199, 317, 331, 341, 351].map((x, i) => (
              <Path key={x} d={`M${x} 76l8 -${22 + i % 3 * 6} 8 ${22 + i % 3 * 6}Z`} />
            ))}
          </G>
        )}
        {scene === 'Review' || wide ? (
          <G transform="translate(294 58)">
            <Path d="M-12 13V0H12V13Z" fill="#FFD691" />
            <Path d="M-17 1L0 -11L17 1ZM-12 -8L0 -17L12 -8Z" fill="#E55542" />
            <Path d="M-3 13V5H3V13Z" fill="#49314B" />
          </G>
        ) : null}
        <Path d="M173 18q5 -2 9 3q2 -6 9 -6m4 -8q4 -1 7 3q2 -4 7 -4" fill="none" stroke={wide ? palette.onAccent : palette.ink} strokeWidth={2} strokeLinecap="round" />
      </Svg>
    </View>
  );
}
