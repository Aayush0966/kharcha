import { memo } from 'react';
import { View } from 'react-native';
import Svg, { Circle, Ellipse, G, Path, Rect } from 'react-native-svg';

import { useTheme } from '../theme/ThemeProvider';

const ink = '#192C50';
const gold = '#FFCA56';
const cream = '#FFF8DF';
const coral = '#FE7058';
const teal = '#25AC97';
const blue = '#4067D8';
const skies = {
  cash: ['#BAE7CC', '#FFF3AE', '#409E94', '#358679'],
  card: ['#BCD7F8', '#FFA960', '#8A82CE', '#524999'],
  wallet: ['#FFDDAD', '#FF886B', '#AF7094', '#744C78'],
  lock: ['#303B72', '#FFDA84', '#6265A5', '#403F80'],
  message: ['#B9E6FB', '#FFAB65', '#6E98CC', '#375BA0'],
  bank: ['#B0E8DB', '#FFF6AE', '#4FAAB0', '#297480'],
  sim: ['#E5D9FF', '#FFA3A1', '#9286CC', '#605098'],
  done: ['#FFF0B3', '#FF9770', '#80B39A', '#358679'],
  chart: ['#CFE1FF', '#FFAC76', '#7D91D6', '#5366AF'],
  files: ['#FFE0CB', '#FF9161', '#B17882', '#894D69'],
  valley: ['#FBC88C', '#FFF3AE', '#CF7871', '#934D68'],
};
type Subject = keyof typeof skies;

function Coin({ x, y, scale = 1 }: { x: number; y: number; scale?: number }) {
  return (
    <G transform={`translate(${x} ${y}) scale(${scale})`}>
      <Circle cx={2} cy={3} r={16} fill="#B65F34" />
      <Circle r={16} fill={gold} stroke={cream} strokeWidth={1.5} />
      <Circle r={12} fill="none" stroke="#EA8E32" strokeWidth={1.6} />
      <Path d="M-5-6H5M-5-2H5M-4-6C4-6 4 2-4 2L3 8" stroke="#A4542D" strokeWidth={2} fill="none" strokeLinecap="round" />
    </G>
  );
}

function ObjectArt({ subject }: { subject: Subject }) {
  switch (subject) {
    case 'cash':
      return (
        <G transform="rotate(-12)">
          <Rect x={-58} y={-25} width={111} height={64} rx={5} fill={ink} />
          <Rect x={-55} y={-34} width={112} height={64} rx={5} fill={teal} stroke={ink} strokeWidth={3} />
          <Rect x={-45} y={-25} width={92} height={46} rx={5} stroke={cream} strokeWidth={3} fill="none" />
          <Coin x={0} y={-2} scale={1.25} /><Coin x={49} y={32} />
        </G>
      );
    case 'card':
      return (
        <G transform="rotate(9)">
          <Rect x={-59} y={-37} width={118} height={74} rx={11} fill={blue} stroke={ink} strokeWidth={3} />
          <Path d="M-58-14H58" stroke={ink} strokeWidth={15} />
          <Rect x={-44} y={3} width={26} height={19} rx={4} fill={gold} />
          <Circle cx={20} cy={14} r={11} fill={coral} /><Circle cx={34} cy={14} r={11} fill={gold} />
        </G>
      );
    case 'wallet':
      return (
        <G transform="rotate(-7)">
          <Rect x={-59} y={-26} width={114} height={70} rx={11} fill={ink} />
          <G transform="rotate(-16)">
            <Rect x={-40} y={-49} width={78} height={42} rx={4} fill={teal} stroke={ink} strokeWidth={2} />
            <Rect x={-34} y={-44} width={66} height={32} rx={3} stroke={cream} fill="none" />
            <Circle cx={-1} cy={-28} r={11} fill={cream} />
          </G>
          <Rect x={-26} y={-44} width={79} height={47} rx={6} fill={gold} transform="rotate(16)" />
          <Path d="M-27-31H52" stroke={ink} strokeWidth={8} transform="rotate(16)" />
          <Rect x={-60} y={-18} width={116} height={64} rx={10} fill={blue} stroke={ink} strokeWidth={2.5} />
          <Rect x={-53} y={-11} width={102} height={50} rx={6} fill="none" stroke={cream} strokeDasharray="4 4" />
          <Rect x={22} y={1} width={42} height={25} rx={11} fill={ink} />
          <Circle cx={35} cy={13} r={5} fill={gold} />
          <Coin x={-52} y={29} /><Coin x={62} y={-33} scale={0.78} />
        </G>
      );
    case 'lock':
      return (
        <G>
          <Path d="M0-53Q18-37 51-34Q53 27 0 53Q-53 27-51-34Q-18-37 0-53Z" fill={teal} stroke={ink} strokeWidth={3} />
          <Path d="M0-43Q17-31 42-27Q41 20 0 42Q-41 20-42-27Q-17-31 0-43Z" fill="none" stroke={cream} strokeWidth={2} />
          <Path d="M-14 0V-11a14 14 0 0 1 28 0V0" fill="none" stroke={cream} strokeWidth={7} />
          <Rect x={-23} y={-5} width={46} height={33} rx={6} fill={gold} stroke={ink} strokeWidth={2} />
          <Path d="M0 10v8" stroke={ink} strokeWidth={4} /><Circle cy={9} r={5} fill={ink} />
        </G>
      );
    case 'message':
      return (
        <G>
          <G transform="rotate(-10)">
            <Rect x={-39} y={-51} width={59} height={101} rx={12} fill={ink} />
            <Rect x={-34} y={-46} width={49} height={85} rx={8} fill={cream} />
            <Path d="M-19-42H0M-14 44h9" stroke={blue} strokeWidth={3} strokeLinecap="round" />
            <Path d="M-26 20H7M-26 28H-4" stroke={teal} strokeWidth={4} strokeLinecap="round" />
          </G>
          <Path d="M-8-26h61q9 0 9 9V5q0 9-9 9H12L-2 25V14h-6q-9 0-9-9v-22q0-9 9-9" fill={blue} stroke={ink} strokeWidth={2} />
          <Path d="M-5-12h47M-5-2h28" stroke={cream} strokeWidth={4} strokeLinecap="round" />
          <Coin x={52} y={-27} scale={0.86} />
        </G>
      );
    case 'bank':
      return (
        <G stroke={ink} strokeWidth={2} strokeLinejoin="round">
          <Path d="M-55-20 0-50 55-20V-13H-55Z" fill={coral} />
          <Circle cy={-29} r={7} fill={gold} />
          {[-42,-18,6,30].map(x => <Path key={x} d={`M${x}-13h12v44h-12Z`} fill={cream} />)}
          <Path d="M-50 30H50V38H-50ZM-57 38H57V46H-57Z" fill={blue} />
          <Coin x={46} y={26} scale={1.2} />
        </G>
      );
    case 'sim':
      return (
        <G>
          {[-1, 1].map(side => (
            <G key={side} transform={`translate(${side * 23} ${side * 3}) rotate(${side * 15})`}>
              <Path d="M-26-35q0-6 6-6H9L26-24V35q0 6-6 6H-20q-6 0-6-6Z" fill={side < 0 ? blue : coral} stroke={ink} strokeWidth={2.5} />
              <Rect x={-16} y={-10} width={32} height={37} rx={7} fill={gold} />
              <Path d="M-5-10V27M5-10V27M-16 2H-5M5 2H16M-16 15H-5M5 15H16" stroke={ink} strokeWidth={1.5} />
              <Circle cx={-13} cy={-27} r={4} fill={cream} />
            </G>
          ))}
        </G>
      );
    case 'done':
      return (
        <G>
          <Circle r={48} fill={cream} stroke={ink} strokeWidth={2} />
          <Circle r={40} fill={teal} />
          <Path d="M-21 0-5 16 24-17" fill="none" stroke={cream} strokeWidth={9} strokeLinecap="round" strokeLinejoin="round" />
          <Coin x={39} y={32} scale={0.9} />
        </G>
      );
    case 'files':
      return (
        <G stroke={ink} strokeWidth={2.5} strokeLinejoin="round">
          <Path d="M-53 37V-32H-9L3-20H48V37Z" fill={coral} />
          <Path d="M-33 28V-46H33V28Z" fill={cream} />
          <Path d="M-21-31H20M-21-21H10" />
          <Path d="M-53 39-42-10H60L48 39Z" fill={gold} />
          <Path d="M-10 10H22l-7-7m5 18H-12l7 7" fill="none" strokeWidth={4} />
        </G>
      );
    case 'chart':
      return (
        <G>
          {[-45,-12,21].map((x,i) => <Rect key={x} x={x} y={9-i*21} width={24} height={34+i*21} rx={5} fill={[coral,gold,teal][i]} stroke={ink} strokeWidth={2} />)}
          <Path d="M-52-5-25-28-10-22 20-49m-15 0h15v15" fill="none" stroke={ink} strokeWidth={5} strokeLinecap="round" />
          <Coin x={45} y={31} />
        </G>
      );
    case 'valley': return null;
  }
}

export const Spot = memo(function Spot({ subject, size = 48 }: { subject: Subject; size?: number }) {
  return <Svg width={size} height={size} viewBox="-77 -65 154 130" accessible={false}><ObjectArt subject={subject} /></Svg>;
});

export const Postcard = memo(function Postcard({ subject, compact = false }: { subject: Subject; compact?: boolean }) {
  const { look } = useTheme();
  const [sky, sun, ridge, hill] = skies[subject];
  const village = subject === 'bank' || subject === 'files';
  const night = subject === 'lock';
  const terraces = subject === 'sim' || subject === 'done';
  return (
    <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
      style={{ overflow: 'hidden', backgroundColor: sky, borderRadius: Math.max(16, look.radius.card), aspectRatio: compact ? 3.25 : 2.12 }}>
      <Svg width="100%" height="100%" viewBox="0 0 360 170" preserveAspectRatio="xMidYMid slice">
        <Circle cx={280} cy={55} r={37} fill={sun} />
        {night && <G>
          <Circle cx={265} cy={39} r={35} fill={sky} />
          <Path d="M39 63h7m-3-4v8m35-28h7m-3-4v8m240-6h7m-3-4v8M218 57h8m-4-4v8" stroke={cream} strokeWidth={2} />
        </G>}
        {!night && <Path d="M-6 44H56q-7-14-19-10Q24 12 8 36ZM249 65h80q-10-12-25-8-12-18-30 0-16-3-25 8" fill={cream} opacity={0.72} />}
        <Path d="M0 100 48 55 67 68 118 19 173 79 203 57 241 90 302 42 360 91V170H0Z" fill={ridge} />
        <Path d="M80 56 118 19 151 55 127 43 122 54 110 39 101 52 99 45ZM267 70 302 42 333 68 308 57 302 62 295 55Z" fill={cream} />
        <Path d="M0 71Q42 77 79 107Q129 75 197 102Q279 124 360 65V170H0Z" fill={hill} />
        <Path d="M0 117Q90 86 134 112T250 117T360 111V170H0Z" fill={ink} opacity={0.7} />
        <Path d="M0 132Q90 127 174 132T360 119V170H0Z" fill="#52BBB3" />
        <Path d="M0 142h66m-22 6h44m190-14h32m-20 8h52m-125 16h56m-180-3h25" stroke={cream} strokeWidth={2} opacity={0.65} />
        {village && [18,49,77,253,284,315].map((x,i) => (
          <G key={x} transform={`translate(${x} ${i % 2 ? 72 : 91})`}>
            <Path d="M0 0h28v44H0Z" fill={i % 2 ? coral : gold} />
            <Path d="M-3 0l17-12L31 0Z" fill={ink} />
            <Path d="M7 6v7m7-7v7m7-7v7M7 21v7m7-7v7m7-7v7" stroke={cream} strokeWidth={4} />
          </G>
        ))}
        {terraces && <G>
          <Path d="M0 69Q46 85 72 110T198 120T360 70V170H0Z" fill={hill} />
          <Path d="M0 81Q44 99 68 120T192 135T360 84M0 94Q44 112 68 133T192 148T360 97M0 107Q44 125 68 146T192 161T360 110" fill="none" stroke={cream} strokeWidth={4} opacity={0.45} />
        </G>}
        {!village && !night && !terraces && <G transform="translate(64 126)">
          <Path d="M-17 0V-28h34V0M-10-28V-45h20V-28" fill="#FFB26C" />
          <Path d="M-28-20Q-10-22 0-35Q10-22 28-20L22-16H-22ZM-21-35Q-6-37 0-50Q6-37 21-35L14-32H-14Z" fill={coral} stroke={ink} strokeWidth={2} />
          <Path d="M-5 0v-12H5V0M0-48v-10" fill={ink} stroke={ink} strokeWidth={2} />
        </G>}
        <Path d="M0 92Q31 123 92 126L126 136H0ZM360 85Q336 119 266 124L360 133Z" fill={ink} />
        {(night ? [3,18,31,43,60,71,82,300,320,340,350] : [3,18,31,307,321,343,356]).map((x,i) => <Path key={x} d={`M${x} 124l-10 -1 6 -13h-4l8 -${21+i%3*8} 8 ${21+i%3*8}h-4l6 13Z`} fill={ink} />)}
        {subject === 'done' && <G>
          <Path d="M0 32Q71 83 151 46M219 46Q287 85 360 32" fill="none" stroke={ink} strokeWidth={1.4} />
          {[14,36,58,80,102,124,235,257,279,301,323,345].map((x,i) => (
            <Path key={x} d={`M${x} ${[41,51,57,60,60,56,54,60,60,58,52,42][i]}l15 ${i % 6 < 3 ? 3 : -3} -2 16-13-1Z`}
              fill={[blue,cream,coral,teal,gold][i % 5]} />
          ))}
        </G>}
        <Path d="M220 40q6 0 10 6 4-7 11-7m-1-9q4 0 7 4 3-5 8-5" fill="none" stroke={subject === 'lock' ? cream : ink} strokeWidth={2} strokeLinecap="round" />
        {subject !== 'valley' && <G transform={`translate(180 85) scale(${compact ? 0.85 : 1.16})`}>
          <Ellipse cy={48} rx={65} ry={7} fill={ink} opacity={0.3} />
          <ObjectArt subject={subject} />
          <Path d="M-66-45l3 8 8 3-8 3-3 8-3-8-8-3 8-3ZM73 7l2 6 6 2-6 2-2 6-2-6-6-2 6-2Z" fill={cream} />
        </G>}
      </Svg>
    </View>
  );
});
