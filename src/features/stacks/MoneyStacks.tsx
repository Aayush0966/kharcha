import { memo, useCallback, useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import {
  GestureDetector,
  usePanGesture,
  usePinchGesture,
  useSimultaneousGestures,
  useTapGesture,
  useExclusiveGestures,
} from 'react-native-gesture-handler';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedProps,
  useAnimatedReaction,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withDecay,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import Svg, { G, Path } from 'react-native-svg';
import { scheduleOnRN } from 'react-native-worklets';

import { mix } from '../../theme/color';
import { useMotion } from '../../theme/motion';
import { useTheme } from '../../theme/ThemeProvider';
import { motion } from '../../theme/tokens';
import {
  bandsPath,
  castShadowPath,
  facePath,
  faceLight,
  fitScale,
  hitTest,
  paintOrder,
  projectPoint,
  topArtPath,
  type Box,
  type Camera,
  type Face,
} from '../../visual/projection';
import { artFor, MAX_STACK_HEIGHT, NOTE_D, NOTE_W, type StackScene } from '../../visual/stackGeometry';

const APath = Animated.createAnimatedComponent(Path);

export const DEFAULT_YAW = -Math.PI / 5;
export const DEFAULT_PITCH = 0.52;
const PITCH_MIN = 0.22;
const PITCH_MAX = 1.15;
const ZOOM_MIN = 0.6;
const ZOOM_MAX = 2.4;
/** Embedded scenes open turned slightly away and settle to the default angle. */
const INTRO_SWING = 0.32;
const INTRO_MS = 900;

export interface StackCameraControls {
  rotateBy: (radians: number) => void;
  zoomBy: (factor: number) => void;
  reset: () => void;
}

// -- colour (JS side; face lighting is fixed in world space) ----------------------

interface Material {
  top: string;
  art: string;
  sides: Record<Exclude<Face, 'top'>, string>;
  bands: string;
  outline: string;
}

function material(pigment: string, palette: { noteLight: string; noteEdge: string; noteShadow: string }): Material {
  const edge = mix(palette.noteEdge, pigment, 0.42);
  const shade = (face: Face) => mix(edge, palette.noteShadow, (1 - faceLight(face)) * 0.75);
  return {
    top: mix(palette.noteLight, pigment, 0.3),
    art: mix(pigment, palette.noteShadow, 0.15),
    sides: { front: shade('front'), back: shade('back'), left: shade('left'), right: shade('right') },
    bands: mix(pigment, palette.noteShadow, 0.35),
    outline: mix(pigment, palette.noteShadow, 0.45),
  };
}

// -- one stack -----------------------------------------------------------------

interface Anim {
  yaw: SharedValue<number>;
  pitch: SharedValue<number>;
  zoom: SharedValue<number>;
  t: SharedValue<number>;
  baseScale: number;
  cx: number;
  cy: number;
}

interface StackShape {
  categoryId: string;
  /** Interpolated from `from*` to `to*` by anim.t, so stacks grow and slide when data changes. */
  fromX: number;
  fromZ: number;
  fromH: number;
  toX: number;
  toZ: number;
  toH: number;
  bandHeight: number;
  bands: number;
  /** Share of the shared timeline this stack waits before it moves (0 to STAGGER). */
  delay: number;
}

/** Stacks rise one after another across this share of the stack animation. */
const STAGGER = 0.3;

const SIDE_FACES: Exclude<Face, 'top'>[] = ['back', 'left', 'right', 'front'];

function cameraOf(a: Anim, yaw: number, pitch: number, zoom: number): Camera {
  'worklet';
  return { yaw, pitch, scale: a.baseScale * zoom, cx: a.cx, cy: a.cy };
}

function boxAt(s: StackShape, timeline: number): Box {
  'worklet';
  // Each stack runs its own ease-out (cubic) inside its slice of the shared, linear timeline.
  const local = Math.min(1, Math.max(0, (timeline - s.delay) / (1 - STAGGER)));
  const t = 1 - (1 - local) * (1 - local) * (1 - local);
  return {
    x: s.fromX + (s.toX - s.fromX) * t,
    z: s.fromZ + (s.toZ - s.fromZ) * t,
    w: NOTE_W,
    d: NOTE_D,
    h: s.fromH + (s.toH - s.fromH) * t,
  };
}

/**
 * Soft shadows for every stack, in three layers: a wide faint penumbra, the
 * cast shadow along the light, and a dark contact edge. One path per layer
 * for the whole table, so overlapping shadows merge instead of darkening, and
 * the scene pays for four animated hooks instead of five per stack.
 */
const StackShadows = memo(function StackShadows({ shapes, anim, cam, color }: { shapes: readonly StackShape[]; anim: Anim; cam: SharedValue<Camera>; color: string }) {
  const layer = (kind: 0 | 1 | 2) => {
    'worklet';
    let d = '';
    const t = anim.t.get();
    for (let i = 0; i < shapes.length; i++) {
      const b = boxAt(shapes[i]!, t);
      d +=
        kind === 0
          ? castShadowPath(b, cam.value, 0.16, 1.15)
          : kind === 1
            ? castShadowPath(b, cam.value, 0.02)
            : facePath('top', { x: b.x - 0.05, z: b.z - 0.05, w: b.w + 0.1, d: b.d + 0.1, h: 0 }, cam.value);
    }
    return d;
  };
  const penumbra = useAnimatedProps(() => ({ d: layer(0) }));
  const cast = useAnimatedProps(() => ({ d: layer(1) }));
  const contact = useAnimatedProps(() => ({ d: layer(2) }));
  return (
    <G>
      <APath animatedProps={penumbra} fill={color} opacity={0.05} />
      <APath animatedProps={cast} fill={color} opacity={0.09} />
      <APath animatedProps={contact} fill={color} opacity={0.16} />
    </G>
  );
});

const Stack3D = memo(function Stack3D({
  shape,
  anim,
  cam,
  mat,
  selected,
  dimmed,
  art,
}: {
  shape: StackShape;
  anim: Anim;
  cam: SharedValue<Camera>;
  mat: Material;
  selected: boolean;
  dimmed: boolean;
  art: readonly number[];
}) {
  const box = useDerivedValue(() => boxAt(shape, anim.t.get()));

  const back = useAnimatedProps(() => ({ d: facePath('back', box.value, cam.value) }));
  const left = useAnimatedProps(() => ({ d: facePath('left', box.value, cam.value) }));
  const right = useAnimatedProps(() => ({ d: facePath('right', box.value, cam.value) }));
  const front = useAnimatedProps(() => ({ d: facePath('front', box.value, cam.value) }));
  const top = useAnimatedProps(() => ({ d: facePath('top', box.value, cam.value) }));
  const bands = useAnimatedProps(() => ({
    d: bandsPath(box.value, cam.value, shape.bandHeight, shape.bands),
  }));
  const artwork = useAnimatedProps(() => ({ d: topArtPath(box.value, cam.value, art) }));
  const sideProps = { back, left, right, front };

  return (
    <G opacity={dimmed ? 0.4 : 1}>
      {SIDE_FACES.map((f) => (
        <APath key={f} animatedProps={sideProps[f]} fill={mat.sides[f]} stroke={mat.outline} strokeWidth={0.6} strokeLinejoin="round" />
      ))}
      <APath animatedProps={bands} stroke={mat.bands} strokeWidth={0.7} opacity={0.55} fill="none" />
      <APath animatedProps={top} fill={mat.top} stroke={selected ? mat.art : mat.outline} strokeWidth={selected ? 2 : 0.6} strokeLinejoin="round" />
      <APath animatedProps={artwork} stroke={mat.art} strokeWidth={0.7} opacity={0.75} fill="none" />
    </G>
  );
});

// -- scene ----------------------------------------------------------------------

export interface MoneyStacksProps {
  scene: StackScene;
  colors: Record<string, string>;
  width: number;
  height: number;
  selectedId: string | null;
  onSelect: (categoryId: string | null) => void;
  /** Receives imperative camera controls for the on-screen buttons. */
  controlsRef?: (c: StackCameraControls) => void;
  accessibilityLabel: string;
  /**
   * Inside a scrolling page: only a sideways drag turns the table (vertical
   * drags scroll the page), no pinch, and the camera settles in with a short swing.
   */
  embedded?: boolean;
}

/**
 * The 3D money stacks. A hand-written orthographic projection drawn with
 * react-native-svg; projection runs in worklets so orbiting and pinching stay
 * on the UI thread. See docs/MONEY_STACKS.md for why there is no WebGL here.
 */
export function MoneyStacks({ scene, colors, width, height, selectedId, onSelect, controlsRef, accessibilityLabel, embedded = false }: MoneyStacksProps) {
  const { palette } = useTheme();
  const m = useMotion();

  const yaw = useSharedValue(embedded && !m.reduced ? DEFAULT_YAW - INTRO_SWING : DEFAULT_YAW);
  const pitch = useSharedValue(DEFAULT_PITCH);
  const zoom = useSharedValue(1);
  const t = useSharedValue(m.reduced ? 1 : 0);

  const baseScale = useMemo(
    () => fitScale(scene.extentX, scene.extentZ, MAX_STACK_HEIGHT, width, height),
    [scene.extentX, scene.extentZ, width, height],
  );
  // Floor centre sits low in the frame so tall stacks have headroom.
  const anim: Anim = useMemo(
    () => ({ yaw, pitch, zoom, t, baseScale, cx: width / 2, cy: height * 0.7 }),
    [yaw, pitch, zoom, t, baseScale, width, height],
  );

  // Interpolation endpoints. When the scene changes, each stack starts from
  // where its category stood in the previous scene (or from the floor if it
  // is new). The previous scene is tracked as derived state, not a ref.
  const [scenes, setScenes] = useState<{ current: StackScene; previous: StackScene | null }>({ current: scene, previous: null });
  if (scenes.current !== scene) setScenes({ current: scene, previous: scenes.current });
  const previousScene = scenes.current === scene ? scenes.previous : scenes.current;
  const shapes = useMemo<StackShape[]>(() => {
    const before = new Map((previousScene?.stacks ?? []).map((s) => [s.categoryId, s]));
    const bandHeight = scene.denominationMinor * scene.heightPerMinor * scene.notesPerBand;
    const n = scene.stacks.length;
    return scene.stacks.map((s, i) => {
      const prev = before.get(s.categoryId);
      return {
        categoryId: s.categoryId,
        fromX: prev?.x ?? s.x,
        fromZ: prev?.z ?? s.z,
        fromH: prev?.height ?? 0,
        toX: s.x,
        toZ: s.z,
        toH: s.height,
        bandHeight,
        bands: s.bands,
        delay: n > 1 ? (i / (n - 1)) * STAGGER : 0,
      };
    });
  }, [scene, previousScene]);

  useEffect(() => {
    if (m.reduced) {
      t.set(1);
      return;
    }
    // Stack construction / resizing: the one authored motion on this screen.
    // Linear timeline; each stack eases inside its own staggered slice (boxAt).
    t.set(0);
    t.set(withTiming(1, { duration: motion.stack, easing: Easing.linear }));
  }, [shapes, m.reduced, t]);

  // Painter's order: recomputed on the UI thread, sent to JS only when it changes.
  // An order computed for an older set of shapes is ignored.
  const [ordered, setOrdered] = useState<{ shapes: StackShape[]; order: number[] } | null>(null);
  const order = ordered && ordered.shapes === shapes ? ordered.order : shapes.map((_, i) => i);
  useAnimatedReaction(
    () => {
      const cam = cameraOf(anim, yaw.get(), pitch.get(), 1);
      const boxes: Box[] = [];
      for (let i = 0; i < shapes.length; i++) boxes.push(boxAt(shapes[i]!, 1));
      return paintOrder(boxes, cam).join(',');
    },
    (key, prev) => {
      if (key !== prev) scheduleOnRN(setOrdered, { shapes, order: key === '' ? [] : key.split(',').map(Number) });
    },
    [shapes, anim],
  );

  const handleTap = useCallback(
    (x: number, y: number) => {
      const cam = cameraOf(anim, yaw.get(), pitch.get(), zoom.get());
      const boxes = shapes.map((s) => boxAt(s, 1));
      const hit = hitTest(boxes, cam, x, y);
      onSelect(hit >= 0 ? shapes[hit]!.categoryId : null);
    },
    [anim, shapes, yaw, pitch, zoom, onSelect],
  );

  const reduced = m.reduced;
  useEffect(() => {
    // Gentle camera move as the embedded scene appears; cancelled by the first drag.
    if (embedded && !m.reduced) yaw.set(withTiming(DEFAULT_YAW, { duration: INTRO_MS, easing: m.focal.easing }));
  }, [embedded, m.reduced, m.focal.easing, yaw]);

  const pan = usePanGesture({
    // RNGH forbids minDistance with fail offsets; embedded uses offsets instead.
    // No spread here: the worklets Babel plugin rejects it in gesture configs.
    minDistance: embedded ? undefined : 6,
    activeOffsetX: embedded ? [-12, 12] : undefined,
    failOffsetY: embedded ? [-10, 10] : undefined,
    onBegin: () => {
      'worklet';
      cancelAnimation(yaw);
    },
    onUpdate: (e) => {
      'worklet';
      yaw.set(yaw.get() + e.changeX * 0.0085);
      if (!embedded) pitch.set(Math.min(PITCH_MAX, Math.max(PITCH_MIN, pitch.get() + e.changeY * 0.004)));
    },
    onDeactivate: (e) => {
      'worklet';
      if (!reduced) yaw.set(withDecay({ velocity: e.velocityX * 0.0085, deceleration: 0.992 }));
    },
  });
  const pinch = usePinchGesture({
    enabled: !embedded,
    onUpdate: (e) => {
      'worklet';
      zoom.set(Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, zoom.get() * e.scaleChange)));
    },
  });
  const tap = useTapGesture({
    maxDuration: 250,
    onDeactivate: (e) => {
      'worklet';
      scheduleOnRN(handleTap, e.x, e.y);
    },
  });
  const gesture = useExclusiveGestures(useSimultaneousGestures(pan, pinch), tap);

  useEffect(() => {
    controlsRef?.({
      rotateBy: (r) => {
        yaw.set(withSpring(yaw.get() + r, m.spring));
      },
      zoomBy: (f) => {
        zoom.set(withTiming(Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, zoom.get() * f)), m.state));
      },
      reset: () => {
        yaw.set(withSpring(DEFAULT_YAW, m.spring));
        pitch.set(withSpring(DEFAULT_PITCH, m.spring));
        zoom.set(withSpring(1, m.spring));
      },
    });
  }, [controlsRef, yaw, pitch, zoom, m.spring, m.state]);

  const art = artFor(scene.stacks.length);
  const mats = useMemo(() => {
    const out: Record<string, Material> = {};
    for (const s of scene.stacks) out[s.categoryId] = material(colors[s.categoryId] ?? palette.inkMuted, palette);
    return out;
  }, [scene.stacks, colors, palette]);

  // One camera for the whole scene, shared by every stack and the shadows.
  const cam = useDerivedValue(() => cameraOf(anim, yaw.get(), pitch.get(), zoom.get()));

  // The table the notes stand on: a mat under the layout, lit by the theme's floor colour.
  const floor = useMemo(
    () => ({ x: -scene.extentX - 0.75, z: -scene.extentZ - 0.7, w: scene.extentX * 2 + 1.5, d: scene.extentZ * 2 + 1.4, h: 0 }),
    [scene.extentX, scene.extentZ],
  );
  const floorProps = useAnimatedProps(() => ({ d: facePath('top', floor, cam.value) }));
  const floorEdgeProps = useAnimatedProps(() => {
    const g = 0.22;
    const b = { x: floor.x - g, z: floor.z - g, w: floor.w + g * 2, d: floor.d + g * 2, h: 0 };
    return { d: facePath('top', b, cam.value) };
  });

  // Label above the selected stack, tracking it as the camera moves.
  const selectedShape = shapes.find((s) => s.categoryId === selectedId) ?? null;
  const labelStyle = useAnimatedStyle(() => {
    if (!selectedShape) return { opacity: 0 };
    const b = boxAt(selectedShape, t.get());
    const p = projectPoint(b.x + b.w / 2, b.h, b.z + b.d / 2, cameraOf(anim, yaw.get(), pitch.get(), zoom.get()));
    return { opacity: 1, transform: [{ translateX: p[0] - 5 }, { translateY: p[1] - 22 }] };
  });

  return (
    <GestureDetector gesture={gesture}>
      <View
        style={{ width, height }}
        accessible
        accessibilityRole="image"
        accessibilityLabel={accessibilityLabel}
        accessibilityHint={embedded ? 'Drag sideways to turn the table. Tap a stack to inspect it.' : 'Drag to rotate, pinch to zoom. The list below has the same values.'}
        testID="money-stacks-3d"
      >
        <Svg width={width} height={height}>
          <APath animatedProps={floorEdgeProps} fill={palette.floor} opacity={0.45} />
          <APath animatedProps={floorProps} fill={palette.floor} stroke={palette.rule} strokeWidth={StyleSheet.hairlineWidth * 2} />
          <StackShadows shapes={shapes} anim={anim} cam={cam} color={palette.noteShadow} />
          {order.map((i) => {
            const shape = shapes[i];
            if (!shape) return null;
            return (
              <Stack3D
                key={shape.categoryId}
                shape={shape}
                anim={anim}
                cam={cam}
                mat={mats[shape.categoryId]!}
                selected={shape.categoryId === selectedId}
                dimmed={selectedId !== null && shape.categoryId !== selectedId}
                art={art}
              />
            );
          })}
        </Svg>
        <Animated.View pointerEvents="none" style={[styles.pin, labelStyle]}>
          <View style={[styles.pinDot, { backgroundColor: palette.ink, borderColor: palette.paper }]} />
        </Animated.View>
      </View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  pin: { position: 'absolute', left: 0, top: 0 },
  pinDot: { width: 10, height: 10, borderRadius: 5, borderWidth: 2 },
});
