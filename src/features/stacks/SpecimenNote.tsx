import Svg, { Path, Rect, Text as SvgText } from 'react-native-svg';

import { fontFor } from '../../theme/fonts';
import { useTheme } from '../../theme/ThemeProvider';
import { NOTE_ART } from '../../visual/noteArt';

const DEVANAGARI_DIGITS = ['०', '१', '२', '३', '४', '५', '६', '७', '८', '९'];

export function toDevanagariDigits(n: number): string {
  return String(n).replace(/\d/g, (d) => DEVANAGARI_DIGITS[Number(d)]!);
}

/** NOTE_ART polylines as a flat path in a w x h box. */
function artPath(w: number, h: number): string {
  let d = '';
  let pen = false;
  for (let i = 0; i + 1 < NOTE_ART.length; i += 2) {
    const u = NOTE_ART[i]!;
    const v = NOTE_ART[i + 1]!;
    if (Number.isNaN(u)) {
      pen = false;
      continue;
    }
    d += `${pen ? 'L' : 'M'}${(u * w).toFixed(1)} ${(v * h).toFixed(1)}`;
    pen = true;
  }
  return d;
}

/**
 * Kharcha's fictional specimen note, flat. Original artwork (frame, guilloche
 * waves, rosette); denomination in Latin and Devanagari numerals. Not a copy
 * of any Nepal Rastra Bank note, and labelled as a specimen.
 */
export function SpecimenNote({ rupees, color, width = 132 }: { rupees: number; color: string; width?: number }) {
  const { palette } = useTheme();
  const height = Math.round(width * 0.46);
  return (
    <Svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} accessible={false} importantForAccessibility="no">
      <Rect x={0.5} y={0.5} width={width - 1} height={height - 1} rx={2} fill={palette.noteLight} stroke={color} strokeWidth={1} />
      <Path d={artPath(width, height)} stroke={color} strokeWidth={0.8} fill="none" opacity={0.8} />
      <SvgText x={width * 0.09} y={height * 0.3} fontSize={11} fontFamily={fontFor('mono', 'medium')} fill={color}>
        {rupees.toLocaleString('en-IN')}
      </SvgText>
      <SvgText x={width * 0.75} y={height * 0.59} fontSize={12} textAnchor="middle" fontFamily={fontFor('ui', 'semibold', '१')} fill={color}>
        {toDevanagariDigits(rupees)}
      </SvgText>
      <SvgText x={width * 0.09} y={height * 0.86} fontSize={6.5} letterSpacing={0.6} fontFamily={fontFor('mono', 'regular')} fill={palette.inkMuted}>
        SPECIMEN · NOT MONEY
      </SvgText>
    </Svg>
  );
}
