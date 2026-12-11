import type { LayoutRectangle } from 'react-native';

export function categoryAt(rects: Record<string, LayoutRectangle>, x: number, y: number) {
  'worklet';
  for (const id of Object.keys(rects)) {
    const r = rects[id]!;
    if (x >= r.x && x < r.x + r.width && y >= r.y && y < r.y + r.height) return id;
  }
  return null;
}
