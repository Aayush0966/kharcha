import { memo } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { SvgXml } from 'react-native-svg';

import { useTheme } from '../theme/ThemeProvider';

const DAWN = { sky: '#F5F1DF', haze: '#F8D3A5', far: '#99AFA2', mid: '#5E8B80', near: '#346959', pine: '#164A3D', lake: '#A7C9BB', snow: '#FFFAEB', sun: '#EF9962' };
const NIGHT = { sky: '#132B30', haze: '#476A67', far: '#64807E', mid: '#3B635F', near: '#254F47', pine: '#102F29', lake: '#345F58', snow: '#BED8CD', sun: '#F7DFA6' };

const fir = (fill: string, x: number, y: number, s: number) =>
  `<path fill="${fill}" transform="translate(${x} ${y}) scale(${s})" d="M0 0-3 6-1.6 6-5 12-2.5 12-6 19-1 18-1 22H1V18L6 19 2.5 12 5 12 1.6 6 3 6Z"/>`;

/** The home screen widget draws the same lake: modules/kharcha-widgets, WidgetArt.kt. */
function lake(c: typeof DAWN, w: number, h: number, shore: number, boats: readonly number[]): string {
  const depth = h - shore;
  const scale = w / 400;
  const flag = shore + depth * 0.42;
  const pole = flag + 5 - 26;
  const bank = `M${w} ${shore - 3}Q${0.95 * w} ${shore + 3} ${0.92 * w} ${flag - 2}Q${0.9 * w} ${flag + 5} ${0.865 * w} ${flag + 7}Q${0.83 * w} ${flag + 9} ${0.86 * w} ${flag + 13}Q${0.93 * w} ${flag + 22} ${0.95 * w} ${h}H${w}Z`;
  const from = 0.13 * w;
  const fleet = boats.map((progress, i) => {
    const x = from + 0.67 * w * Math.min(1, Math.max(0, progress));
    const y = shore + depth * (boats.length === 1 ? 0.36 : 0.24 + (i * 0.56) / (boats.length - 1));
    return `${x - 19 > from ? `<path stroke="${c.snow}" stroke-width="2" stroke-linecap="round" stroke-dasharray="1 7" opacity=".85" d="M${from} ${y + 3}H${x - 19}"/>` : ''}
<g transform="translate(${x} ${y})"><path fill="#744634" d="M-15 0q15 4 30-1l-5 6h-20Z"/><path fill="#FFFAEB" d="M0 -1v-20l13 17Z"/><path fill="#FFFAEB" opacity=".8" d="M-2 -2v-14l-9 12Z"/></g>`;
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}"><defs>
<linearGradient id="sky" x2="0%" y2="100%"><stop offset=".3" stop-color="${c.sky}"/><stop offset="1" stop-color="${c.haze}"/></linearGradient>
<linearGradient id="water" x2="0%" y2="100%"><stop stop-color="${c.lake}"/><stop offset="1" stop-color="${c.mid}"/></linearGradient></defs>
<rect width="${w}" height="${shore + 4}" fill="url(#sky)"/>
<g transform="translate(0 ${shore - 277 * 0.42 * scale}) scale(${scale} ${0.42 * scale})">
<path fill="${c.far}" d="M0 236 28 214 44 222 62 213 89 235 117 221 137 237 174 208 184 211 201 198 213 211 222 207 248 224 268 216 290 229 320 211 335 218 363 193 400 224V290H0Z"/>
<path fill="${c.snow}" d="m143 232 31-24 10 3 17-13 12 13 9-4 26 17-26-10-3 6-11-8-7 7-4-13-12 12-10-5-12 10-4-1ZM335 218l28-25 26 23-23-12-5 6-2-7Z"/>
<path fill="${c.mid}" d="M0 218 37 234 56 233 82 249 107 244 126 250 148 237 182 251 216 232 232 236 251 226 274 241 295 238 312 243 348 226 365 229 400 211V285H0Z"/>
<path fill="${c.near}" d="M0 224Q42 229 86 254T175 267L215 279H0ZM400 226Q372 230 350 246T285 263L243 277H400Z"/>
<path fill="${c.pine}" opacity=".83" d="M0 246 22 253 46 255 75 267 125 274 180 278H0ZM400 249 377 255 348 264 302 273 266 278H400Z"/></g>
<rect y="${shore}" width="${w}" height="${depth}" fill="url(#water)"/>
<path stroke="${c.snow}" opacity=".45" stroke-linecap="round" stroke-width="1.4" d="M${0.3 * w} ${shore + 9}h${0.12 * w}M${0.52 * w} ${shore + 12}h${0.09 * w}M${0.2 * w} ${h - 9}h${0.1 * w}M${0.5 * w} ${h - 14}h${0.08 * w}"/>
<path fill="${c.pine}" d="${bank}"/>
<path stroke="${c.snow}" stroke-width="2" stroke-linecap="round" d="M${0.9 * w} ${flag + 5}V${pole}"/>
<path fill="${c.sun}" d="M${0.9 * w + 1} ${pole}l15 5l-15 5Z"/>
<path fill="${c.pine}" d="M0 ${shore - 2}Q${0.07 * w} ${shore + 2} ${0.1 * w} ${shore + depth * 0.45}T${0.16 * w} ${h}H0Z"/>
${fir(c.pine, 0.965 * w, shore - 22, 1.3)}${fir(c.pine, 0.99 * w, shore - 14, 1.1)}${fir(c.pine, 0.02 * w, shore - 24, 1.4)}${fir(c.pine, 0.055 * w, shore - 12, 1.1)}
${fleet.join('')}</svg>`;
}

/** Each boat has sailed as far as its goal is saved. Decoration: the words beside it say the same. */
export const GoalLake = memo(function GoalLake({ boats, height, shore }: { boats: readonly number[]; height: number; shore: number }) {
  const { mode } = useTheme();
  const { width } = useWindowDimensions();
  return (
    <View pointerEvents="none" importantForAccessibility="no-hide-descendants" style={[StyleSheet.absoluteFill, { height }]}>
      <SvgXml xml={lake(mode === 'dark' ? NIGHT : DAWN, width, height, shore, boats)} width="100%" height="100%" />
    </View>
  );
});
