import { useMemo } from 'react';
import Svg, { G, Path } from 'react-native-svg';

import { categoryColor } from '../../theme/categoryColors';
import { mix } from '../../theme/color';
import { useTheme } from '../../theme/ThemeProvider';
import { facePath, fitScale, paintOrder, type Box, type Camera, type Face } from '../../visual/projection';
import { MAX_STACK_HEIGHT, NOTE_D, NOTE_W, type StackScene } from '../../visual/stackGeometry';
import { DEFAULT_PITCH, DEFAULT_YAW } from './MoneyStacks';

const FACES: Face[] = ['back', 'left', 'right', 'front', 'top'];

/** Static miniature of the month's stacks for the Overview entry point. Same geometry, no interaction. */
export function StackThumbnail({ scene, width, height }: { scene: StackScene; width: number; height: number }) {
  const { palette, scheme } = useTheme();
  const paths = useMemo(() => {
    const cam: Camera = {
      yaw: DEFAULT_YAW,
      pitch: DEFAULT_PITCH,
      scale: fitScale(scene.extentX, scene.extentZ, MAX_STACK_HEIGHT, width, height),
      cx: width / 2,
      cy: height * 0.72,
    };
    const boxes: Box[] = scene.stacks.map((s) => ({ x: s.x, z: s.z, w: NOTE_W, d: NOTE_D, h: s.height }));
    return paintOrder(boxes, cam).map((i) => {
      const pigment = categoryColor(scene.stacks[i]!.categoryId, scheme);
      return {
        key: scene.stacks[i]!.categoryId,
        faces: FACES.map((f) => ({
          f,
          d: facePath(f, boxes[i]!, cam),
          fill: f === 'top' ? mix(palette.noteLight, pigment, 0.3) : mix(mix(palette.noteEdge, pigment, 0.42), palette.noteShadow, f === 'front' ? 0.12 : 0.28),
        })),
        outline: mix(pigment, palette.noteShadow, 0.45),
      };
    });
  }, [scene, width, height, palette, scheme]);
  return (
    <Svg width={width} height={height} accessible={false} importantForAccessibility="no-hide-descendants">
      {paths.map((p) => (
        <G key={p.key}>
          {p.faces.map((x) => (x.d ? <Path key={x.f} d={x.d} fill={x.fill} stroke={p.outline} strokeWidth={0.6} strokeLinejoin="round" /> : null))}
        </G>
      ))}
    </Svg>
  );
}
