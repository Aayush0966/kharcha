/**
 * Minimal orthographic 3D for the money stacks, written as worklets so it can
 * run on the UI thread during gestures. Also plain functions, so Jest tests
 * and the benchmark call them directly.
 *
 * World: y is up, the floor is y = 0. The camera orbits: `yaw` turns around
 * the vertical axis, `pitch` tilts down toward the floor (radians, > 0).
 * After rotation, larger depth means closer to the viewer.
 */

export interface Camera {
  yaw: number;
  pitch: number;
  /** Pixels per world unit. */
  scale: number;
  cx: number;
  cy: number;
}

export interface Box {
  x: number;
  z: number;
  w: number;
  d: number;
  h: number;
}

export type Face = 'top' | 'front' | 'back' | 'left' | 'right';
export const FACES: readonly Face[] = ['top', 'front', 'back', 'left', 'right'];

/** Light comes from above, slightly left and toward the viewer's default position. */
const LIGHT = normalize3(-0.45, 0.82, 0.36);

function normalize3(x: number, y: number, z: number): [number, number, number] {
  const l = Math.hypot(x, y, z);
  return [x / l, y / l, z / l];
}

export function projectPoint(x: number, y: number, z: number, cam: Camera): [number, number, number] {
  'worklet';
  const cy = Math.cos(cam.yaw);
  const sy = Math.sin(cam.yaw);
  const cp = Math.cos(cam.pitch);
  const sp = Math.sin(cam.pitch);
  const x1 = x * cy - z * sy;
  const z1 = x * sy + z * cy;
  const y2 = y * cp - z1 * sp;
  const z2 = y * sp + z1 * cp;
  return [cam.cx + x1 * cam.scale, cam.cy - y2 * cam.scale, z2];
}

function faceNormal(face: Face): [number, number, number] {
  'worklet';
  switch (face) {
    case 'top':
      return [0, 1, 0];
    case 'front':
      return [0, 0, 1];
    case 'back':
      return [0, 0, -1];
    case 'left':
      return [-1, 0, 0];
    case 'right':
      return [1, 0, 0];
  }
}

/** Depth component of a rotated normal; > 0 means the face looks at the viewer. */
export function faceFacing(face: Face, cam: Camera): number {
  'worklet';
  const n = faceNormal(face);
  const z1 = n[0] * Math.sin(cam.yaw) + n[2] * Math.cos(cam.yaw);
  return n[1] * Math.sin(cam.pitch) + z1 * Math.cos(cam.pitch);
}

/** Lambert term in 0..1 for a face (world-space light, so lighting stays put as you orbit). */
export function faceLight(face: Face): number {
  'worklet';
  const n = faceNormal(face);
  const lambert = Math.max(0, n[0] * LIGHT[0] + n[1] * LIGHT[1] + n[2] * LIGHT[2]);
  return 0.38 + 0.62 * lambert;
}

/** Corners of a face, counter-clockwise from the viewer's side, in world space. */
function faceCorners(face: Face, b: Box): number[][] {
  'worklet';
  const x0 = b.x;
  const x1 = b.x + b.w;
  const z0 = b.z;
  const z1 = b.z + b.d;
  const h = b.h;
  switch (face) {
    case 'top':
      return [[x0, h, z0], [x1, h, z0], [x1, h, z1], [x0, h, z1]];
    case 'front':
      return [[x0, 0, z1], [x1, 0, z1], [x1, h, z1], [x0, h, z1]];
    case 'back':
      return [[x1, 0, z0], [x0, 0, z0], [x0, h, z0], [x1, h, z0]];
    case 'left':
      return [[x0, 0, z0], [x0, 0, z1], [x0, h, z1], [x0, h, z0]];
    case 'right':
      return [[x1, 0, z1], [x1, 0, z0], [x1, h, z0], [x1, h, z1]];
  }
}

/** One decimal, without toFixed's string overhead. */
function r1(v: number): number {
  'worklet';
  return Math.round(v * 10) / 10;
}

/** SVG path for a face, or '' when it faces away (or the box is flat). */
export function facePath(face: Face, b: Box, cam: Camera): string {
  'worklet';
  if (faceFacing(face, cam) <= 0.0001) return '';
  if (face !== 'top' && b.h <= 0) return '';
  const pts = faceCorners(face, b);
  let d = '';
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i]!;
    const s = projectPoint(p[0]!, p[1]!, p[2]!, cam);
    d += (i === 0 ? 'M' : 'L') + r1(s[0]) + ' ' + r1(s[1]);
  }
  return d + 'Z';
}

/**
 * Band lines up the visible side faces: one line every `bandHeight`, `count`
 * lines in total. Shows how many notes (or bundles) make up the stack.
 */
export function bandsPath(b: Box, cam: Camera, bandHeight: number, count: number): string {
  'worklet';
  if (count <= 0 || bandHeight <= 0 || b.h <= 0) return '';
  let d = '';
  const sides: Face[] = ['front', 'back', 'left', 'right'];
  for (let f = 0; f < sides.length; f++) {
    const face = sides[f]!;
    if (faceFacing(face, cam) <= 0.0001) continue;
    const c = faceCorners(face, b);
    // Projection is linear: project the bottom edge and one unit up, then step.
    const a0 = projectPoint(c[0]![0]!, 0, c[0]![2]!, cam);
    const e0 = projectPoint(c[1]![0]!, 0, c[1]![2]!, cam);
    const a1 = projectPoint(c[0]![0]!, bandHeight, c[0]![2]!, cam);
    const dx = a1[0] - a0[0];
    const dy = a1[1] - a0[1];
    for (let k = 1; k <= count; k++) {
      if (k * bandHeight >= b.h - 0.0001) break;
      d += 'M' + r1(a0[0] + dx * k) + ' ' + r1(a0[1] + dy * k) + 'L' + r1(e0[0] + dx * k) + ' ' + r1(e0[1] + dy * k);
    }
  }
  return d;
}

/**
 * Maps note-face artwork (polylines in u,v ∈ [0,1]) onto the top face.
 * `art` is a flat list: [u0, v0, u1, v1, ..., NaN, NaN, u0, v0, ...] where a
 * NaN pair starts a new polyline.
 */
export function topArtPath(b: Box, cam: Camera, art: readonly number[]): string {
  'worklet';
  if (faceFacing('top', cam) <= 0.0001) return '';
  // The top face is an affine image of the note: origin + u * U + v * V.
  const o = projectPoint(b.x, b.h, b.z, cam);
  const pu = projectPoint(b.x + b.w, b.h, b.z, cam);
  const pv = projectPoint(b.x, b.h, b.z + b.d, cam);
  const ux = pu[0] - o[0];
  const uy = pu[1] - o[1];
  const vx = pv[0] - o[0];
  const vy = pv[1] - o[1];
  let d = '';
  let pen = false;
  for (let i = 0; i + 1 < art.length; i += 2) {
    const u = art[i]!;
    const v = art[i + 1]!;
    if (u !== u) {
      // NaN marks the start of a new polyline.
      pen = false;
      continue;
    }
    d += (pen ? 'L' : 'M') + r1(o[0] + u * ux + v * vx) + ' ' + r1(o[1] + u * uy + v * vy);
    pen = true;
  }
  return d;
}

/** Floor offset per unit of height for a shadow cast by LIGHT (falls back and to the right). */
export const SHADOW_DX = -LIGHT[0] / LIGHT[1];
export const SHADOW_DZ = -LIGHT[2] / LIGHT[1];

/**
 * The shadow a box casts on the floor: the hull of its footprint and the
 * footprint moved along the light by its height. `grow` widens it for a soft
 * outer layer. Valid because the light is fixed with dx > 0 and dz < 0.
 */
export function castShadowPath(b: Box, cam: Camera, grow: number, length = 1): string {
  'worklet';
  if (faceFacing('top', cam) <= 0.0001) return '';
  const dx = SHADOW_DX * b.h * length;
  const dz = SHADOW_DZ * b.h * length;
  const x0 = b.x - grow;
  const x1 = b.x + b.w + grow;
  const z0 = b.z - grow;
  const z1 = b.z + b.d + grow;
  const pts = [
    [x0, z1],
    [x1, z1],
    [x1 + dx, z1 + dz],
    [x1 + dx, z0 + dz],
    [x0 + dx, z0 + dz],
    [x0, z0],
  ];
  let d = '';
  for (let i = 0; i < pts.length; i++) {
    const p = projectPoint(pts[i]![0]!, 0, pts[i]![1]!, cam);
    d += (i === 0 ? 'M' : 'L') + r1(p[0]) + ' ' + r1(p[1]);
  }
  return d + 'Z';
}

/** Depth of a box's floor centre: used to order stacks back-to-front. */
export function boxDepth(b: Box, cam: Camera): number {
  'worklet';
  return projectPoint(b.x + b.w / 2, 0, b.z + b.d / 2, cam)[2];
}

/** Indices of boxes from farthest to nearest. */
export function paintOrder(boxes: readonly Box[], cam: Camera): number[] {
  'worklet';
  const idx: number[] = [];
  for (let i = 0; i < boxes.length; i++) idx.push(i);
  idx.sort((a, b) => boxDepth(boxes[a]!, cam) - boxDepth(boxes[b]!, cam));
  return idx;
}

function pointInPolygon(px: number, py: number, poly: [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i]!;
    const [xj, yj] = poly[j]!;
    if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Topmost box under a screen point (nearest first), or -1. */
export function hitTest(boxes: readonly Box[], cam: Camera, px: number, py: number): number {
  const order = paintOrder(boxes, cam).reverse();
  for (const i of order) {
    const b = boxes[i]!;
    for (const face of FACES) {
      if (faceFacing(face, cam) <= 0.0001) continue;
      const poly = faceCorners(face, { ...b, h: Math.max(b.h, 0.02) }).map(
        (p) => projectPoint(p[0]!, p[1]!, p[2]!, cam).slice(0, 2) as [number, number],
      );
      if (pointInPolygon(px, py, poly)) return i;
    }
  }
  return -1;
}

/** Scale that fits the whole scene in a viewport, for the default camera. */
export function fitScale(extentX: number, extentZ: number, maxHeight: number, width: number, height: number): number {
  const spanX = 2 * Math.hypot(extentX, extentZ) + 0.6;
  const spanY = maxHeight + 2 * extentZ + 0.8;
  return Math.min(width / spanX, height / spanY);
}
