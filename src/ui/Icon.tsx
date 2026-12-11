import Svg, { Circle, Path, Rect } from 'react-native-svg';

/**
 * Kharcha's own icon set: one 24-unit grid, 1.6 stroke, square caps where the
 * shape allows. Drawn for this app; no emoji or third-party glyph fonts.
 */
export type IconName =
  | 'overview'
  | 'activity'
  | 'accounts'
  | 'review'
  | 'settings'
  | 'plus'
  | 'minus'
  | 'search'
  | 'back'
  | 'close'
  | 'chevron'
  | 'check'
  | 'link'
  | 'unlink'
  | 'stack'
  | 'phone'
  | 'lock'
  | 'shield'
  | 'sms'
  | 'edit'
  | 'trash'
  | 'rotate'
  | 'bars'
  | 'prev'
  | 'next'
  | 'transfer'
  | 'warning';

export function Icon({
  name,
  size = 24,
  color,
  strokeWidth = 1.6,
}: {
  name: IconName;
  size?: number;
  color: string;
  strokeWidth?: number;
}) {
  const p = { stroke: color, strokeWidth, fill: 'none', strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" accessible={false} importantForAccessibility="no">
      {(() => {
        switch (name) {
          case 'overview':
            // Three stacked notes.
            return (
              <>
                <Path d="M4 17.5h16M4 14h16" {...p} />
                <Rect x={4} y={6} width={16} height={4.5} rx={0.6} {...p} />
              </>
            );
          case 'activity':
            return <Path d="M4 6.5h16M4 12h11M4 17.5h7" {...p} />;
          case 'accounts':
            return (
              <>
                <Rect x={3.5} y={6} width={17} height={12} rx={1} {...p} />
                <Path d="M3.5 10h17M7 14.5h4" {...p} />
              </>
            );
          case 'review':
            return (
              <>
                <Path d="M5 4.5h14v15H5z" {...p} />
                <Path d="M8.5 12l2.2 2.2L15.5 9.5" {...p} />
              </>
            );
          case 'settings':
            return (
              <>
                <Path d="M4 7h9M17 7h3M4 17h3M11 17h9" {...p} />
                <Circle cx={15} cy={7} r={2} {...p} />
                <Circle cx={9} cy={17} r={2} {...p} />
              </>
            );
          case 'plus':
            return <Path d="M12 5v14M5 12h14" {...p} />;
          case 'minus':
            return <Path d="M5 12h14" {...p} />;
          case 'search':
            return (
              <>
                <Circle cx={10.5} cy={10.5} r={5.5} {...p} />
                <Path d="M15 15l4.5 4.5" {...p} />
              </>
            );
          case 'back':
            return <Path d="M14.5 5.5L8 12l6.5 6.5" {...p} />;
          case 'prev':
            return <Path d="M14 7l-5 5 5 5" {...p} />;
          case 'next':
          case 'chevron':
            return <Path d="M10 7l5 5-5 5" {...p} />;
          case 'close':
            return <Path d="M6.5 6.5l11 11M17.5 6.5l-11 11" {...p} />;
          case 'check':
            return <Path d="M5 12.5l4.5 4.5L19 7.5" {...p} />;
          case 'link':
            return <Path d="M10 14l4-4M8.5 11.5l-2 2a3 3 0 004.2 4.2l2-2M15.5 12.5l2-2a3 3 0 00-4.2-4.2l-2 2" {...p} />;
          case 'unlink':
            return <Path d="M8.5 11.5l-2 2a3 3 0 004.2 4.2l2-2M15.5 12.5l2-2a3 3 0 00-4.2-4.2l-2 2M4.5 4.5l15 15" {...p} />;
          case 'stack':
            return (
              <>
                <Path d="M4 9.5l8-4 8 4-8 4z" {...p} />
                <Path d="M4 13l8 4 8-4M4 16.5l8 4 8-4" {...p} />
              </>
            );
          case 'phone':
            return (
              <>
                <Rect x={7} y={3.5} width={10} height={17} rx={1.5} {...p} />
                <Path d="M10.5 17.5h3" {...p} />
              </>
            );
          case 'lock':
            return (
              <>
                <Rect x={5} y={10.5} width={14} height={9.5} rx={1} {...p} />
                <Path d="M8 10.5V8a4 4 0 018 0v2.5" {...p} />
              </>
            );
          case 'shield':
            return <Path d="M12 3.5l7 2.5v5.5c0 4.2-3 7.6-7 9-4-1.4-7-4.8-7-9V6z" {...p} />;
          case 'sms':
            return (
              <>
                <Path d="M4 5.5h16v11H9l-5 3.5z" {...p} />
                <Path d="M8 10h8M8 13h5" {...p} />
              </>
            );
          case 'edit':
            return <Path d="M5 19l1-4L15.5 5.5l3 3L9 18zM13.5 7.5l3 3" {...p} />;
          case 'trash':
            return <Path d="M5 7h14M10 7V4.5h4V7M7 7l1 12.5h8L17 7" {...p} />;
          case 'rotate':
            return <Path d="M19 12a7 7 0 11-2.1-5M19 4.5v4h-4" {...p} />;
          case 'bars':
            return <Path d="M5 6h14M5 12h9M5 18h5" {...p} />;
          case 'transfer':
            return <Path d="M5 8.5h13l-3.5-3.5M19 15.5H6l3.5 3.5" {...p} />;
          case 'warning':
            return (
              <>
                <Path d="M12 4l9 15.5H3z" {...p} />
                <Path d="M12 10v4M12 16.8v.2" {...p} />
              </>
            );
        }
      })()}
    </Svg>
  );
}
