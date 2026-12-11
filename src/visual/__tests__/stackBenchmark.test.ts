/**
 * Benchmark for the lightweight renderer (see docs/MONEY_STACKS.md).
 * Measures per-frame projection cost while orbiting, using exactly what the
 * renderer draws (artFor picks the lighter artwork above 8 stacks).
 * Node's JIT is faster than Hermes, so budgets here are a fraction of a
 * 16.7 ms (60 Hz) frame.
 */
import { minor } from '../../domain/money';
import { bandsPath, FACES, facePath, paintOrder, topArtPath, type Box, type Camera } from '../projection';
import { artFor, buildStackScene, NOTE_D, NOTE_W } from '../stackGeometry';

function bench(stackCount: number): { perFrameMs: number; chars: number } {
  const scene = buildStackScene(
    Array.from({ length: stackCount }, (_, i) => ({ categoryId: `c${i}`, amountMinor: minor(400_000 - i * 10_000) })),
  );
  const art = artFor(scene.stacks.length);
  const boxes: Box[] = scene.stacks.map((s) => ({ x: s.x, z: s.z, w: NOTE_W, d: NOTE_D, h: s.height }));
  const bandH = scene.denominationMinor * scene.heightPerMinor * scene.notesPerBand;
  const frames = 600;
  let chars = 0;
  const start = performance.now();
  for (let f = 0; f < frames; f++) {
    const cam: Camera = { yaw: f * 0.01, pitch: 0.5, scale: 40, cx: 180, cy: 300 };
    paintOrder(boxes, cam);
    for (let i = 0; i < boxes.length; i++) {
      const b = boxes[i]!;
      for (const face of FACES) chars += facePath(face, b, cam).length;
      chars += bandsPath(b, cam, bandH, scene.stacks[i]!.bands).length;
      chars += topArtPath(b, cam, art).length;
    }
  }
  return { perFrameMs: (performance.now() - start) / frames, chars: Math.round(chars / frames) };
}

test.each([4, 8, 18])('projecting %i stacks while orbiting stays far inside a frame', (n) => {
  const r = bench(n);
  console.info(`[stack-bench] ${n} stacks: ${r.perFrameMs.toFixed(3)} ms/frame, ${r.chars} path chars/frame`);
  expect(r.chars).toBeGreaterThan(0);
  expect(r.perFrameMs).toBeLessThan(3);
});
