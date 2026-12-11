import { memo, useEffect, type ReactElement } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedProps, useAnimatedStyle, useSharedValue, withDelay, withSpring, withTiming } from 'react-native-reanimated';
import Svg, { Circle, Ellipse, G, Path, Rect } from 'react-native-svg';

import { mix } from '../theme/color';
import { useMotion } from '../theme/motion';
import { useTheme } from '../theme/ThemeProvider';
import type { Palette } from '../theme/tokens';

/**
 * Kharcha's illustrations: banknotes, bundles, receipts, coins and money
 * trails drawn as flat vector objects on a 240 × 160 board. Every colour comes
 * from the active palette's `art*` tokens, so each theme family repaints them.
 * Decorative only: the text next to an illustration always carries the meaning.
 *
 * One entrance, once: the ground fades in, the objects rise and settle, then
 * the money trail draws. Reduced motion shows the finished picture.
 */
export type IllustrationName =
  | 'welcome'
  | 'privacy'
  | 'connect'
  | 'noTransactions'
  | 'noSpending'
  | 'reviewClear'
  | 'reconciled'
  | 'insights'
  | 'noResults';

const W = 240;
const H = 160;
/** Longer than any trail on the board, so dash-offset drawing works without measuring. */
const TRAIL_LEN = 600;

const APath = Animated.createAnimatedComponent(Path);

interface Scene {
  ground: ReactElement;
  objects: ReactElement;
  trail?: string;
  pips?: readonly (readonly [number, number])[];
}

// -- primitives -------------------------------------------------------------------

function wave(x: number, y: number, len: number, amp: number, period = 8): string {
  let d = `M${x} ${y}q${period / 4} ${-amp} ${period / 2} 0`;
  for (let i = period / 2; i < len; i += period / 2) d += `t${period / 2} 0`;
  return d;
}

function Shadow({ c, cx, cy, rx }: { c: Palette; cx: number; cy: number; rx: number }) {
  return <Ellipse cx={cx} cy={cy} rx={rx} ry={rx * 0.14} fill={c.artShadow} opacity={0.12} />;
}

/** A specimen banknote: border, guilloche, medallion, denomination bar. */
function Note({ c, x, y, w = 112, h = 52, r = 0, fill }: { c: Palette; x: number; y: number; w?: number; h?: number; r?: number; fill?: string }) {
  return (
    <G transform={`translate(${x} ${y}) rotate(${r} ${w / 2} ${h / 2})`}>
      <Rect width={w} height={h} rx={3} fill={fill ?? c.artFill} stroke={c.artLine} strokeWidth={1.2} />
      <Rect x={5} y={5} width={w - 10} height={h - 10} rx={1.5} fill="none" stroke={c.artLine} strokeWidth={0.6} opacity={0.45} />
      <Path d={wave(11, h / 2 - 4, w * 0.46, 2.6)} stroke={c.artLine} strokeWidth={0.7} fill="none" opacity={0.5} />
      <Path d={wave(11, h / 2 + 4, w * 0.46, 2.6)} stroke={c.artLine} strokeWidth={0.7} fill="none" opacity={0.5} />
      <Circle cx={w - h * 0.5} cy={h / 2} r={h * 0.27} fill={c.artPaper} stroke={c.artLine} strokeWidth={0.8} />
      <Circle cx={w - h * 0.5} cy={h / 2} r={h * 0.17} fill="none" stroke={c.artLine} strokeWidth={0.6} opacity={0.55} />
      <Rect x={10} y={9} width={w * 0.16} height={4} fill={c.artLine} opacity={0.65} />
    </G>
  );
}

/** A strapped bundle of notes; the strap carries the one accent. */
function Bundle({ c, x, y, w = 116, h = 50, r = 0, count = 4 }: { c: Palette; x: number; y: number; w?: number; h?: number; r?: number; count?: number }) {
  const notes = [];
  for (let i = count - 1; i >= 0; i--) notes.push(<Note key={i} c={c} x={i * 1.5} y={-i * 4} w={w} h={h} />);
  const sx = w * 0.36;
  return (
    <G transform={`translate(${x} ${y}) rotate(${r} ${w / 2} ${h / 2})`}>
      {notes}
      <Rect x={sx} y={-(count - 1) * 4 - 1} width={15} height={h + (count - 1) * 4 + 2} fill={c.artAccent} />
      <Path d={`M${sx} ${h / 2 - 3}h15M${sx} ${h / 2 + 3}h15`} stroke={c.artPaper} strokeWidth={0.8} opacity={0.7} />
    </G>
  );
}

/** A flat coin seen from above at a low angle; `stack` piles them. */
function Coins({ c, cx, cy, r = 13, stack = 1 }: { c: Palette; cx: number; cy: number; r?: number; stack?: number }) {
  const rim = mix(c.artMetal, c.artShadow, 0.35);
  const out = [];
  for (let i = 0; i < stack; i++) {
    const y = cy - i * 5.5;
    out.push(
      <G key={i}>
        <Ellipse cx={cx} cy={y + 2.6} rx={r} ry={r * 0.42} fill={rim} stroke={c.artLine} strokeWidth={0.8} />
        <Ellipse cx={cx} cy={y} rx={r} ry={r * 0.42} fill={c.artMetal} stroke={c.artLine} strokeWidth={0.8} />
        <Ellipse cx={cx} cy={y} rx={r * 0.66} ry={r * 0.27} fill="none" stroke={c.artLine} strokeWidth={0.6} opacity={0.55} />
      </G>,
    );
  }
  return <G>{out}</G>;
}

/** An upright coin, face on. */
function CoinFace({ c, cx, cy, r = 10 }: { c: Palette; cx: number; cy: number; r?: number }) {
  return (
    <G>
      <Circle cx={cx} cy={cy} r={r} fill={c.artMetal} stroke={c.artLine} strokeWidth={0.9} />
      <Circle cx={cx} cy={cy} r={r * 0.68} fill="none" stroke={c.artLine} strokeWidth={0.6} opacity={0.55} />
      <Path d={`M${cx} ${cy - r * 0.35}v${r * 0.7}`} stroke={c.artLine} strokeWidth={0.9} opacity={0.7} />
    </G>
  );
}

/** A till receipt with a torn edge; `faint` leaves the lines unwritten. */
function Receipt({ c, x, y, w = 56, h = 84, r = 0, faint }: { c: Palette; x: number; y: number; w?: number; h?: number; r?: number; faint?: boolean }) {
  const teeth = Math.floor(w / 6);
  const tw = w / teeth;
  let d = `M0 0H${w}V${h}`;
  for (let i = 0; i < teeth; i++) d += `l${-tw / 2} 4l${-tw / 2} -4`;
  d += 'Z';
  const lines = [];
  for (let i = 0; i < 5; i++) {
    const ly = 14 + i * 9;
    lines.push(<Path key={i} d={`M8 ${ly}h${(w - 16) * (i % 2 ? 0.55 : 0.8)}M${w - 8} ${ly}h-8`} stroke={c.artLine} strokeWidth={1} opacity={faint ? 0.15 : 0.45} />);
  }
  return (
    <G transform={`translate(${x} ${y}) rotate(${r} ${w / 2} ${h / 2})`}>
      <Path d={d} fill={c.artPaper} stroke={c.artLine} strokeWidth={1.1} strokeLinejoin="round" />
      {lines}
      <Path d={`M8 ${h - 16}H${w - 8}M8 ${h - 13}H${w - 8}`} stroke={c.artLine} strokeWidth={0.7} opacity={faint ? 0.2 : 0.6} />
    </G>
  );
}

function Magnifier({ c, cx, cy, r }: { c: Palette; cx: number; cy: number; r: number }) {
  const k = r * 0.72;
  return (
    <G>
      <Path d={`M${cx + k} ${cy + k}L${cx + k + r * 0.8} ${cy + k + r * 0.8}`} stroke={c.artLine} strokeWidth={r * 0.24} strokeLinecap="round" />
      <Circle cx={cx} cy={cy} r={r} fill={c.artPaper} fillOpacity={0.55} stroke={c.artLine} strokeWidth={2.4} />
      <Path d={`M${cx - r * 0.62} ${cy - r * 0.2}A${r * 0.66} ${r * 0.66} 0 0 1 ${cx - r * 0.1} ${cy - r * 0.64}`} stroke={c.artAccent} strokeWidth={1.6} fill="none" strokeLinecap="round" />
    </G>
  );
}

// -- scenes -----------------------------------------------------------------------

function scene(name: IllustrationName, c: Palette): Scene {
  switch (name) {
    case 'welcome':
      return {
        ground: (
          <G>
            <Shadow c={c} cx={112} cy={136} rx={74} />
            <Shadow c={c} cx={200} cy={136} rx={22} />
          </G>
        ),
        objects: (
          <G>
            <Receipt c={c} x={30} y={20} w={60} h={86} r={-7} />
            <Bundle c={c} x={56} y={82} w={118} h={50} r={-3} />
            <Coins c={c} cx={200} cy={130} r={14} stack={3} />
          </G>
        ),
        trail: 'M174 74C190 44 226 44 222 76C220 92 212 102 202 108',
        pips: [
          [174, 74],
          [202, 108],
        ],
      };
    case 'privacy':
      return {
        ground: <Shadow c={c} cx={120} cy={142} rx={46} />,
        objects: (
          <G>
            <Rect x={88} y={18} width={64} height={120} rx={10} fill={c.artPaper} stroke={c.artLine} strokeWidth={1.4} />
            <Rect x={94} y={30} width={52} height={92} rx={3} fill={c.artFill} opacity={0.55} />
            <Path d="M112 128h16" stroke={c.artLine} strokeWidth={1.4} strokeLinecap="round" />
            <Note c={c} x={99} y={38} w={42} h={22} />
            <Path d="M113 84v-7a7 7 0 0 1 14 0v7" stroke={c.artLine} strokeWidth={2} fill="none" />
            <Rect x={107} y={84} width={26} height={21} rx={3} fill={c.artAccent} stroke={c.artLine} strokeWidth={1} />
            <Circle cx={120} cy={93} r={2.6} fill={c.artPaper} />
            <Path d="M120 95v4" stroke={c.artPaper} strokeWidth={1.6} strokeLinecap="round" />
          </G>
        ),
        // The boundary: what is on this phone stays inside it.
        trail: 'M20 82A100 70 0 1 0 220 82A100 70 0 1 0 20 82',
      };
    case 'connect':
      return {
        ground: (
          <G>
            <Shadow c={c} cx={62} cy={120} rx={42} />
            <Shadow c={c} cx={182} cy={122} rx={44} />
          </G>
        ),
        objects: (
          <G>
            <G transform="translate(22 50) rotate(-6 39 25)">
              <Rect width={78} height={50} rx={6} fill={c.artFill} stroke={c.artLine} strokeWidth={1.2} />
              <Rect x={10} y={14} width={14} height={11} rx={2} fill={c.artMetal} stroke={c.artLine} strokeWidth={0.7} />
              <Path d="M10 36h10M24 36h10M38 36h10M52 36h10" stroke={c.artLine} strokeWidth={1.2} opacity={0.6} />
            </G>
            <Note c={c} x={152} y={42} w={58} h={26} r={-4} />
            <Rect x={142} y={56} width={80} height={56} rx={8} fill={c.artAccent} stroke={c.artLine} strokeWidth={1.2} />
            <Rect x={182} y={72} width={44} height={22} rx={6} fill={c.artPaper} stroke={c.artLine} strokeWidth={1.1} />
            <Circle cx={194} cy={83} r={3.2} fill={c.artMetal} stroke={c.artLine} strokeWidth={0.7} />
            <Coins c={c} cx={124} cy={36} r={9} />
          </G>
        ),
        trail: 'M102 68C112 40 136 40 148 60',
        pips: [
          [102, 68],
          [148, 60],
        ],
      };
    case 'noTransactions': {
      const rules = [];
      for (let i = 0; i < 5; i++) {
        const y = 60 + i * 12;
        rules.push(<Path key={i} d={`M40 ${y}L108 ${y + 2}M132 ${y + 2}L200 ${y}`} stroke={c.artLine} strokeWidth={0.8} opacity={0.22} />);
      }
      return {
        ground: <Shadow c={c} cx={120} cy={136} rx={96} />,
        objects: (
          <G>
            <Path d="M28 40Q74 30 118 42V130Q74 120 28 128Z" fill={c.artPaper} stroke={c.artLine} strokeWidth={1.2} strokeLinejoin="round" />
            <Path d="M122 42Q166 30 212 40V128Q166 120 122 130Z" fill={c.artPaper} stroke={c.artLine} strokeWidth={1.2} strokeLinejoin="round" />
            <Path d="M120 42V130" stroke={c.artLine} strokeWidth={1} />
            {rules}
            <Path d="M146 46V124" stroke={c.artAccent} strokeWidth={1} opacity={0.7} />
            <G transform="rotate(-28 172 100)">
              <Rect x={142} y={96} width={58} height={7} rx={1} fill={c.artMetal} stroke={c.artLine} strokeWidth={0.8} />
              <Path d="M200 96l9 3.5-9 3.5Z" fill={c.artPaper} stroke={c.artLine} strokeWidth={0.8} strokeLinejoin="round" />
            </G>
            <Coins c={c} cx={70} cy={114} r={10} />
          </G>
        ),
        // The first line, waiting to be written.
        trail: 'M152 60c6-4 10 4 16 0s10 4 16 0',
      };
    }
    case 'noSpending':
      return {
        ground: (
          <G>
            <Shadow c={c} cx={120} cy={134} rx={70} />
            <Shadow c={c} cx={44} cy={134} rx={14} />
          </G>
        ),
        objects: (
          <G>
            <Receipt c={c} x={176} y={42} w={44} h={72} r={6} faint />
            <Bundle c={c} x={62} y={78} w={116} h={50} />
            <CoinFace c={c} cx={42} cy={122} r={10} />
          </G>
        ),
        // A seal ring around the untouched strap.
        trail: 'M101 103a10 10 0 1 0 20 0a10 10 0 1 0 -20 0',
      };
    case 'reviewClear':
      return {
        ground: <Shadow c={c} cx={120} cy={132} rx={88} />,
        objects: (
          <G>
            <Path d="M70 56H170L200 88H40Z" fill={c.artPaper} stroke={c.artLine} strokeWidth={1.2} strokeLinejoin="round" />
            <Path d="M40 88H200V118a6 6 0 0 1-6 6H46a6 6 0 0 1-6-6Z" fill={c.artFill} stroke={c.artLine} strokeWidth={1.2} strokeLinejoin="round" />
            <Path d="M94 88q26 16 52 0" stroke={c.artLine} strokeWidth={1.1} fill="none" />
            <Circle cx={176} cy={40} r={20} fill={c.artPaper} stroke={c.artAccent} strokeWidth={2} />
          </G>
        ),
        trail: 'M166 40l7 7l13-14',
      };
    case 'reconciled':
      return {
        ground: (
          <G>
            <Shadow c={c} cx={62} cy={114} rx={44} />
            <Shadow c={c} cx={178} cy={114} rx={44} />
          </G>
        ),
        objects: (
          <G>
            <Note c={c} x={18} y={62} w={88} h={42} r={-5} />
            <Note c={c} x={134} y={62} w={88} h={42} r={5} />
            <Circle cx={120} cy={50} r={12} fill={c.artAccent} stroke={c.artLine} strokeWidth={1} />
            <Path d="M114 50l4 4l8-8" stroke={c.artPaper} strokeWidth={2} fill="none" strokeLinecap="round" strokeLinejoin="round" />
          </G>
        ),
        trail: 'M100 72C102 60 104 55 108 52M132 52C136 55 138 60 140 72',
        pips: [
          [100, 72],
          [140, 72],
        ],
      };
    case 'insights': {
      const side = mix(c.artFill, c.artShadow, 0.25);
      const stack = (x: number, h: number) => {
        const y = 132 - h;
        const bands = [];
        for (let by = y + 6; by < 132; by += 6) bands.push(`M${x} ${by}h40`);
        return (
          <G key={x}>
            <Path d={`M${x} ${y}h40v${h}h-40Z`} fill={c.artFill} stroke={c.artLine} strokeWidth={1} />
            <Path d={`M${x + 40} ${y}l10-6v${h}l-10 6Z`} fill={side} stroke={c.artLine} strokeWidth={1} strokeLinejoin="round" />
            <Path d={`M${x} ${y}l10-6h40l-10 6Z`} fill={c.artPaper} stroke={c.artLine} strokeWidth={1} strokeLinejoin="round" />
            <Path d={bands.join('')} stroke={c.artLine} strokeWidth={0.6} opacity={0.4} />
          </G>
        );
      };
      return {
        ground: <Shadow c={c} cx={118} cy={134} rx={90} />,
        objects: (
          <G>
            {stack(40, 40)}
            {stack(94, 72)}
            {stack(148, 26)}
            <Magnifier c={c} cx={186} cy={50} r={18} />
          </G>
        ),
        trail: 'M65 89L119 57L173 103',
        pips: [
          [65, 89],
          [119, 57],
          [173, 103],
        ],
      };
    }
    case 'noResults':
      return {
        ground: (
          <G>
            <Shadow c={c} cx={110} cy={136} rx={60} />
            <Shadow c={c} cx={184} cy={134} rx={30} />
          </G>
        ),
        objects: (
          <G>
            <Receipt c={c} x={158} y={34} w={52} h={84} r={10} faint />
            <Magnifier c={c} cx={98} cy={70} r={34} />
            <Path d="M78 62h40M78 72h28M78 82h34" stroke={c.artLine} strokeWidth={1.2} opacity={0.2} />
            <CoinFace c={c} cx={46} cy={124} r={10} />
          </G>
        ),
        trail: 'M14 132Q26 120 36 128',
      };
  }
}

// -- component ----------------------------------------------------------------------

/**
 * @param width Board width; height follows at 2:3. Defaults to 240.
 */
export const Illustration = memo(function Illustration({ name, width = W, testID }: { name: IllustrationName; width?: number; testID?: string }) {
  const { palette } = useTheme();
  const m = useMotion();
  const height = (width * H) / W;
  const s = scene(name, palette);

  const ground = useSharedValue(m.reduced ? 1 : 0);
  const rise = useSharedValue(m.reduced ? 1 : 0);
  const draw = useSharedValue(m.reduced ? 1 : 0);
  useEffect(() => {
    if (m.reduced) {
      ground.set(1);
      rise.set(1);
      draw.set(1);
      return;
    }
    ground.set(withTiming(1, m.state));
    rise.set(withDelay(60, withSpring(1, m.spring)));
    draw.set(withDelay(260, withTiming(1, m.stack)));
  }, [name, m, ground, rise, draw]);

  const groundStyle = useAnimatedStyle(() => ({ opacity: ground.get() }));
  const objectStyle = useAnimatedStyle(() => ({
    opacity: Math.min(1, rise.get() * 1.6),
    transform: [{ translateY: (1 - rise.get()) * 12 }],
  }));
  const trailProps = useAnimatedProps(() => ({ strokeDashoffset: TRAIL_LEN * (1 - draw.get()) }));
  const pipStyle = useAnimatedStyle(() => ({ opacity: draw.get() > 0.85 ? 1 : 0 }));

  return (
    <View style={{ width, height }} accessible={false} importantForAccessibility="no-hide-descendants" testID={testID}>
      <Animated.View style={[StyleSheet.absoluteFill, groundStyle]}>
        <Svg width={width} height={height} viewBox={`0 0 ${W} ${H}`}>
          {s.ground}
        </Svg>
      </Animated.View>
      <Animated.View style={[StyleSheet.absoluteFill, objectStyle]}>
        <Svg width={width} height={height} viewBox={`0 0 ${W} ${H}`}>
          {s.objects}
        </Svg>
      </Animated.View>
      {s.trail ? (
        <View style={StyleSheet.absoluteFill}>
          <Svg width={width} height={height} viewBox={`0 0 ${W} ${H}`}>
            <APath
              d={s.trail}
              stroke={palette.artAccent}
              strokeWidth={1.6}
              fill="none"
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeDasharray={[TRAIL_LEN, TRAIL_LEN]}
              animatedProps={trailProps}
            />
          </Svg>
        </View>
      ) : null}
      {s.pips ? (
        <Animated.View style={[StyleSheet.absoluteFill, pipStyle]}>
          <Svg width={width} height={height} viewBox={`0 0 ${W} ${H}`}>
            {s.pips.map(([x, y]) => (
              <Circle key={`${x}-${y}`} cx={x} cy={y} r={3.2} fill={palette.artPaper} stroke={palette.artAccent} strokeWidth={1.6} />
            ))}
          </Svg>
        </Animated.View>
      ) : null}
    </View>
  );
});
