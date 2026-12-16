import { memo, useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import Svg, { Path, SvgXml } from 'react-native-svg';

import { fadeTransition } from '../theme/transition';
import { useTheme } from '../theme/ThemeProvider';

const dawn = {
  sky: '#F5F1DF', haze: '#F8D3A5', far: '#99AFA2', mid: '#5E8B80', near: '#346959',
  pine: '#164A3D', lake: '#A7C9BB', snow: '#FFFAEB', sun: '#EF9962', ink: '#193C32',
};
const night = {
  sky: '#132B30', haze: '#476A67', far: '#64807E', mid: '#3B635F', near: '#254F47',
  pine: '#102F29', lake: '#345F58', snow: '#BED8CD', sun: '#F7DFA6', ink: '#F3F1E7',
};

const illustration = (c: typeof dawn) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 134 400 216" preserveAspectRatio="none"><defs>
<linearGradient id="sky" x2="0%" y2="100%"><stop stop-color="${c.sky}" offset=".385"/><stop stop-color="${c.haze}" offset=".8"/></linearGradient>
<linearGradient id="water" x2="0%" y2="100%"><stop stop-color="${c.lake}"/><stop offset="1" stop-color="${c.mid}"/></linearGradient>
<path id="fir" fill="${c.pine}" d="M0 0-3 6-1.6 6-5 12-2.5 12-6 19-1 18-1 22H1V18L6 19 2.5 12 5 12 1.6 6 3 6Z"/></defs>
<rect width="400" height="350" fill="url(#sky)"/>
<circle cx="327" cy="183" r="39" fill="${c.sun}" opacity=".14"/><circle cx="327" cy="183" r="29" fill="${c.sun}"/>
<g fill="${c.snow}" opacity=".52"><path d="M241 157q14-5 24-3 9-10 25-5 6 4 12 4l22 4ZM301 186q13-4 22-2 10-5 17-2l26 4ZM59 211q15-6 24-4 10-6 22-1l16 5Z"/></g>
<path stroke="${c.ink}" opacity=".55" fill="none" d="M254 196q4-2 7 2 2-5 7-5M276 185q3-1 5 2 1-3 5-4M245 188q3-1 5 2 2-4 5-3"/>
<path fill="${c.far}" d="M0 236 28 214 44 222 62 213 89 235 117 221 137 237 174 208 184 211 201 198 213 211 222 207 248 224 268 216 290 229 320 211 335 218 363 193 400 224V290H0Z"/>
<path fill="${c.snow}" d="m143 232 31-24 10 3 17-13 12 13 9-4 26 17-26-10-3 6-11-8-7 7-4-13-12 12-10-5-12 10-4-1ZM335 218l28-25 26 23-23-12-5 6-2-7Z"/>
<path fill="${c.mid}" d="M0 218 37 234 56 233 82 249 107 244 126 250 148 237 182 251 216 232 232 236 251 226 274 241 295 238 312 243 348 226 365 229 400 211V285H0Z"/>
<path fill="${c.near}" d="M0 224Q42 229 86 254T175 267L215 279H0ZM400 226Q372 230 350 246T285 263L243 277H400Z"/>
<path fill="${c.pine}" opacity=".83" d="M0 246 22 253 46 255 75 267 125 274 180 278H0ZM400 249 377 255 348 264 302 273 266 278H400Z"/>
<rect y="277" width="400" height="73" fill="url(#water)"/>
<path fill="${c.pine}" opacity=".14" d="M0 277H187L94 290 73 302 21 304 0 315ZM400 277H269l59 7 34 12 38 10Z"/>
<path stroke="${c.snow}" opacity=".6" stroke-linecap="round" d="M114 283h43m32 1h73m36 1h21m-6 4h26m-180 1h47m-71 6h39m94-2h55m-11 5h29m-135 4h57m-153 6h50m51 4h81m-1 5h32m-154 4h46"/>

<path fill="${c.pine}" d="M0 277Q33 278 58 291T137 316L188 335H0ZM400 282Q365 293 349 305T276 334H400Z"/>
${Array.from({length:22},(_,i)=>'<use href="#fir" transform="translate('+(i*5-5)+' '+(243+i*2.7+Math.sin(i*13)*6)+') scale('+(2.1-i*.068)+')"/>').join('')}
${Array.from({length:16},(_,i)=>'<use href="#fir" transform="translate('+(403-i*5)+' '+(249+i*3.9+Math.sin(i*3)*7)+') scale('+(2.4-i*.105)+')"/>').join('')}</svg>`;
const skies = { light: illustration(dawn), dark: illustration(night) };
export const skyColor = (dark: boolean) => dark ? night.sky : dawn.sky;

// Parse each landscape once. Switching mode only changes the night layer's
// opacity, so the trees, sky and lake blend without rebuilding the SVG.
const Landscape = memo(function Landscape({ dark }: { dark: boolean }) {
  return <SvgXml xml={dark ? skies.dark : skies.light} width="100%" height="100%" />;
});
export const Lakeside = memo(function Lakeside() {
  const { mode, reducedMotion } = useTheme();
  const drift = useSharedValue(0);
  useEffect(() => {
    drift.set(reducedMotion ? 0 : withTiming(mode === 'dark' ? -20 : 26, { duration: 9000 }));
  }, [drift, reducedMotion, mode]);
  const boat = useAnimatedStyle(() => ({ transform: [{ translateX: drift.get() }] }));
  return (
    <View pointerEvents="none" importantForAccessibility="no-hide-descendants" style={styles.frame}>
      <Landscape dark={false} />
      <Animated.View style={[StyleSheet.absoluteFill, !reducedMotion && fadeTransition, { opacity: mode === 'dark' ? 1 : 0 }]}>
        <Landscape dark />
      </Animated.View>
      <Animated.View style={[styles.boat, boat]}>
        <Svg width={33} height={17} viewBox="215 284 33 17">
          <Path d="M217 294q14 4 29-1l-5 5h-19Z" fill="#744634" />
          <Path d="M231 294v-9l6 8Z" fill="#FFFAEB" />
        </Svg>
      </Animated.View>
    </View>
  );
});

const styles = StyleSheet.create({
  frame: { height: 172, overflow: 'hidden' },
  boat: { position: 'absolute', left: '48%', bottom: 40 },
});
