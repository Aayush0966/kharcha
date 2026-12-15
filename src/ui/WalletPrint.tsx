import { memo } from 'react';
import { View } from 'react-native';
import Animated from 'react-native-reanimated';
import Svg, { Circle, Ellipse, G, Path, Rect } from 'react-native-svg';

import { useMotion } from '../theme/motion';

const ink = '#112F30';
const cream = '#FFF7DF';

function Coin({ transform }: { transform: string }) {
  return (
    <G transform={transform} stroke={ink} strokeWidth={2}>
      <Circle cx={3} cy={4} r={23} fill="#D97433" />
      <Circle r={23} fill="#FFD068" />
      <Circle r={18} fill="none" stroke="#CB742C" strokeWidth={1.5} />
      <Path d="M-10 8V-8H-6C2 -8 2 0 -6 0H-10M-6 0L0 8M10 -2C4 -5 1 0 7 2S10 10 3 7" fill="none" strokeWidth={3} strokeLinecap="round" />
    </G>
  );
}

/** Two separate print layers so the coins arrive after the wallet. */
export const WalletPrint = memo(function WalletPrint({ small = false }: { small?: boolean }) {
  const motion = useMotion();
  const viewBox = small ? '45 5 295 220' : '0 0 360 230';
  return (
    <View accessible={false} importantForAccessibility="no-hide-descendants" pointerEvents="none"
      style={small ? { width: 92, height: 72 } : { overflow: 'hidden', borderRadius: 26, width: '100%', maxWidth: 430, alignSelf: 'center', aspectRatio: 360 / 230 }}>
      <Animated.View entering={motion.rise()} style={{ flex: 1 }}>
        <Svg width="100%" height="100%" viewBox={viewBox}>
          {!small && (
            <G>
              <Rect width={360} height={230} rx={26} fill="#C2EADA" />
              {Array.from({ length: 13 }, (_, i) => (
                <Path key={i} d={`M0 ${104 + i * 8}Q80 ${i * 8 - 4} 180 ${100 + i * 8}T360 ${68 + i * 8}`} fill="none" stroke="#8FCFBC" />
              ))}
              <Ellipse cx={182} cy={204} rx={113} ry={8} fill="#86C7B5" />
            </G>
          )}
          <G transform="rotate(-7 180 130)" stroke={ink} strokeWidth={3} strokeLinejoin="round">
            <Rect x={86} y={75} width={183} height={120} rx={17} fill={ink} />
            <G transform="rotate(-15 150 100)">
              <Rect x={108} y={33} width={83} height={128} rx={5} fill="#6DCC98" />
              <Rect x={116} y={41} width={67} height={108} rx={3} fill="none" strokeWidth={1.4} />
              <Circle cx={149} cy={78} r={24} fill="#C1F3B0" strokeWidth={1.5} />
              <Path d="M126 84L141 66L150 77L161 60L175 86Z" fill="#1A786D" strokeWidth={1.4} />
              <Path d="M153 73L161 60L168 73L161 70Z" fill={cream} stroke="none" />
            </G>
            <G transform="rotate(21 219 90)">
              <Path d="M179 128V26L187 32L195 26L203 32L211 26L219 32L227 26L235 32L243 26L251 32L259 26V128Z" fill={cream} />
              <Path d="M192 49H245M192 62H225M234 62H245M192 73H219M234 73H245M192 88H245" strokeWidth={2} />
            </G>
            <Rect x={86} y={95} width={186} height={105} rx={16} fill="#D35435" />
            <Rect x={84} y={90} width={186} height={104} rx={16} fill="#FF8154" />
            <Rect x={92} y={98} width={170} height={88} rx={10} strokeDasharray="4 4" fill="none" strokeWidth={1.3} />
            <Path d="M111 124V158M113 142L132 124M113 142L132 158" strokeWidth={7} strokeLinecap="round" fill="none" />
            <Path d="M270 124H234A18 18 0 0 0 234 160H270Q277 160 277 153V131Q277 124 270 124Z" fill="#157067" />
            <Circle cx={235} cy={142} r={7} fill="#FFDA7E" />
          </G>
        </Svg>
      </Animated.View>
      <Animated.View entering={motion.rise(3)} style={{ position: 'absolute', width: '100%', height: '100%' }}>
        <Svg width="100%" height="100%" viewBox={viewBox}>
          <Coin transform="translate(63 122) rotate(-22) scale(.78)" />
          <Coin transform="translate(289 64) rotate(16)" />
          <Coin transform="translate(266 188) rotate(12) scale(.9)" />
          <Path d="M64 37Q65 51 79 52Q65 53 64 67Q63 53 49 52Q63 51 64 37M311 124Q312 134 322 135Q312 136 311 146Q310 136 300 135Q310 134 311 124" fill={cream} stroke={ink} strokeWidth={2} />
        </Svg>
      </Animated.View>
    </View>
  );
});
