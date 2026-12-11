# Money stacks

Each spending category is drawn as a stack of notes. The height of a stack is
exactly proportional to the money spent in that category.

## Geometry (`src/visual/stackGeometry.ts`)

- Amounts come straight from `spendingForPeriod(...).byCategory`. The visual
  layer never adds money up itself.
- Every stack in a scene uses the same note and the same height per paisa:
  `height = amountMinor × heightPerMinor`. NPR 5,000 is therefore exactly
  6.25× as tall as NPR 800. Partial notes are allowed, so heights are never
  rounded to whole notes.
- The note is chosen once per scene. It is the smallest of Rs 100, 500, 1,000
  or 5,000 that keeps the tallest stack at 40 notes or fewer. Above that,
  band lines mark bundles of ten notes. The legend states the note used.
- Layout puts the largest stack at the back, so tall stacks do not hide short
  ones.

## Rendering choice and benchmark

The spec asked for a lightweight approach to be benchmarked before adding
expensive 3D dependencies.

**Chosen:** a hand-written orthographic projection (`src/visual/projection.ts`)
drawn with `react-native-svg`, which was already needed for icons. The
projection runs as Reanimated worklets, so orbiting and pinching stay on the
UI thread.

Each stack is five faces plus two extra paths: band lines and the note artwork
on the top face. The lighting is Lambert shading from a fixed light in world
space, so face colours stay constant and are computed once in JS. Faces that
point away from the camera get empty paths. The back-to-front draw order is
recomputed on the UI thread and sent to JS only when the order changes.

**Not added:** three.js / react-three-fiber, expo-gl and Skia. Together they
would add several MB of native and JS code and a GL context, for a scene
of at most about 20 boxes.

**Benchmark** (`src/visual/__tests__/stackBenchmark.test.ts`): per-frame cost
of generating every path while orbiting for 600 frames, in Node on the
development machine.

| Scene | ms per frame | Path characters per frame |
| --- | --- | --- |
| 4 stacks | 0.74 | 16,985 |
| 8 stacks | 1.38 | 33,222 |
| 18 stacks (lighter artwork) | 1.69 | 35,331 |

The first version took 6.0 ms per frame at 18 stacks. Two optimisations
brought it down:

- Band lines and top-face artwork are projected as affine images of one face,
  rather than projecting every point separately.
- Above 8 stacks, the renderer switches to a lighter version of the note art.

**Not measured:** Hermes on a real device. Expect several times slower than
Node, which is still inside a 16.7 ms frame. SVG rasterisation cost is also
unmeasured, because no device or emulator was used.

## The specimen note (`src/visual/noteArt.ts`, `SpecimenNote.tsx`)

The note is original artwork:

- an inset frame;
- interleaved guilloche waves;
- an eight-petal rosette;
- the denomination in Latin and Devanagari numerals;
- the label "SPECIMEN · NOT MONEY".

It contains no portraits, animals, mountains, temples, emblems, signatures,
serial numbers or security features, and is not derived from any Nepal Rastra
Bank note.

## Interaction and accessibility

- Drag to rotate (with inertia unless motion is reduced), pinch to zoom, tap a
  stack to select it and list its payments.
- On-screen buttons do the same things, for anyone who cannot use gestures:
  rotate left or right, reset, and zoom in or out.
- The 2D view (`FlatStacks.tsx`) is the same scene as ruled bars, in the same
  proportions. It is the default when a screen reader is on, and every row is
  a labelled button.
- A month with no spending shows a sample scene (Rs 5,000 beside Rs 800) with
  a visible "SAMPLE DATA · NOT YOURS" tag. Sample stacks cannot be opened.
