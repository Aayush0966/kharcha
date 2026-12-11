import { minor } from '../../domain/money';
import { NOTE_ART } from '../noteArt';
import { bandsPath, facePath, faceFacing, fitScale, hitTest, paintOrder, projectPoint, topArtPath, type Box, type Camera } from '../projection';
import { buildStackScene, chooseDenomination, NOTE_D, NOTE_W } from '../stackGeometry';

const cam: Camera = { yaw: Math.PI / 5, pitch: 0.55, scale: 60, cx: 200, cy: 260 };

describe('stack geometry', () => {
  test('NPR 5,000 stands exactly 6.25 times as tall as NPR 800', () => {
    const scene = buildStackScene([
      { categoryId: 'a', amountMinor: minor(500_000) },
      { categoryId: 'b', amountMinor: minor(80_000) },
    ]);
    const [big, small] = scene.stacks;
    expect(big!.amountMinor).toBe(500_000);
    expect(big!.height / small!.height).toBeCloseTo(6.25, 12);
    expect(big!.noteCount / small!.noteCount).toBeCloseTo(6.25, 12);
    // One denomination for both stacks.
    expect(big!.noteCount * scene.denominationMinor).toBeCloseTo(500_000, 6);
    expect(small!.noteCount * scene.denominationMinor).toBeCloseTo(80_000, 6);
  });

  test('every stack shares one height-per-paisa, so all ratios are exact', () => {
    const amounts = [123_456, 99, 2_500_000, 80_000, 500_000, 1];
    const scene = buildStackScene(amounts.map((a, i) => ({ categoryId: `c${i}`, amountMinor: minor(a) })));
    for (const s of scene.stacks) {
      expect(s.height).toBeCloseTo(s.amountMinor * scene.heightPerMinor, 12);
      for (const t of scene.stacks) expect(s.height / t.height).toBeCloseTo(s.amountMinor / t.amountMinor, 9);
    }
  });

  test('chooses the smallest denomination that keeps stacks readable', () => {
    expect(chooseDenomination(80_000)).toBe(10_000); // Rs 800 -> Rs 100 notes
    expect(chooseDenomination(3_500_000)).toBe(100_000); // Rs 35,000 -> Rs 1,000 notes
    expect(chooseDenomination(90_000_000)).toBe(500_000);
  });

  test('bands count whole notes (or bundles of ten when stacks are tall)', () => {
    const small = buildStackScene([{ categoryId: 'a', amountMinor: minor(350_000) }]);
    expect(small.denominationMinor).toBe(10_000);
    expect(small.notesPerBand).toBe(1);
    expect(small.stacks[0]!.bands).toBe(35);
    const tall = buildStackScene([{ categoryId: 'a', amountMinor: minor(90_000_000) }]);
    expect(tall.notesPerBand).toBe(10);
  });

  test('ignores zero amounts and handles an empty month', () => {
    expect(buildStackScene([]).stacks).toEqual([]);
    expect(buildStackScene([{ categoryId: 'a', amountMinor: minor(0) }]).stacks).toEqual([]);
  });

  test('layout places stacks on distinct grid cells, largest first', () => {
    const scene = buildStackScene(
      Array.from({ length: 9 }, (_, i) => ({ categoryId: `c${i}`, amountMinor: minor((i + 1) * 1000) })),
    );
    const cells = new Set(scene.stacks.map((s) => `${s.x.toFixed(3)},${s.z.toFixed(3)}`));
    expect(cells.size).toBe(9);
    expect(scene.stacks[0]!.amountMinor).toBe(9000);
  });
});

describe('projection', () => {
  const box: Box = { x: 0, z: 0, w: NOTE_W, d: NOTE_D, h: 2 };

  test('top face is visible from above and the bottom of the scene projects lower than the top', () => {
    expect(faceFacing('top', cam)).toBeGreaterThan(0);
    const floor = projectPoint(0, 0, 0, cam);
    const top = projectPoint(0, 2, 0, cam);
    expect(top[1]).toBeLessThan(floor[1]);
  });

  test('exactly two side faces face the viewer at an oblique angle', () => {
    const visible = (['front', 'back', 'left', 'right'] as const).filter((f) => faceFacing(f, cam) > 0);
    expect(visible).toHaveLength(2);
    expect(facePath('top', box, cam)).toMatch(/^M.*Z$/);
  });

  test('bands and artwork produce paths only on visible faces', () => {
    expect(bandsPath(box, cam, 0.5, 3).match(/M/g)).toHaveLength(6); // 3 bands x 2 faces
    expect(topArtPath(box, cam, NOTE_ART)).toContain('M');
  });

  test('hit testing finds the stack under a point and misses empty space', () => {
    const boxes: Box[] = [box, { ...box, x: 3 }];
    const centre = projectPoint(box.x + box.w / 2, box.h, box.z + box.d / 2, cam);
    expect(hitTest(boxes, cam, centre[0], centre[1])).toBe(0);
    expect(hitTest(boxes, cam, -1000, -1000)).toBe(-1);
    expect(paintOrder(boxes, cam)).toHaveLength(2);
  });

  test('fitScale is positive and shrinks for larger scenes', () => {
    expect(fitScale(1, 1, 3, 360, 420)).toBeGreaterThan(fitScale(5, 2, 3, 360, 420));
  });
});
