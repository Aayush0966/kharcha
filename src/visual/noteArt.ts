/**
 * Artwork for Kharcha's fictional specimen note, as polylines in note-local
 * coordinates (u across the long side, v across the short side, both 0-1).
 *
 * Original design: an inset frame, a guilloche band of interleaved waves,
 * and a geometric eight-petal rosette. It deliberately avoids every element
 * of Nepal Rastra Bank notes (no portraits, animals, mountains, temples,
 * emblems, signatures, serials or security features) and is labelled
 * "Specimen · not money" wherever it is shown flat.
 */

const BREAK = [Number.NaN, Number.NaN];

function rect(u0: number, v0: number, u1: number, v1: number): number[] {
  return [u0, v0, u1, v0, u1, v1, u0, v1, u0, v0, ...BREAK];
}

function wave(v: number, amp: number, phase: number, from: number, to: number, steps = 22): number[] {
  const out: number[] = [];
  for (let i = 0; i <= steps; i++) {
    const u = from + ((to - from) * i) / steps;
    out.push(u, v + amp * Math.sin(phase + (i / steps) * Math.PI * 4));
  }
  return [...out, ...BREAK];
}

function rosette(cu: number, cv: number, r: number, aspect: number, petals = 8, steps = 64): number[] {
  const out: number[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = (i / steps) * Math.PI * 2;
    const rr = r * (0.62 + 0.38 * Math.abs(Math.cos((petals / 2) * t)));
    out.push(cu + rr * Math.cos(t) * aspect, cv + rr * Math.sin(t));
  }
  return [...out, ...BREAK];
}

function circle(cu: number, cv: number, r: number, aspect: number, steps = 40): number[] {
  const out: number[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = (i / steps) * Math.PI * 2;
    out.push(cu + r * Math.cos(t) * aspect, cv + r * Math.sin(t));
  }
  return [...out, ...BREAK];
}

/** Note aspect: v units are ~2.16x longer on screen than u units on the note. */
const ASPECT = 0.46;

export const NOTE_ART: readonly number[] = [
  ...rect(0.04, 0.08, 0.96, 0.92),
  ...rect(0.07, 0.16, 0.93, 0.84),
  ...wave(0.36, 0.06, 0, 0.1, 0.56),
  ...wave(0.36, 0.06, Math.PI, 0.1, 0.56),
  ...wave(0.64, 0.06, Math.PI / 2, 0.1, 0.56),
  ...wave(0.64, 0.06, (3 * Math.PI) / 2, 0.1, 0.56),
  ...rosette(0.75, 0.5, 0.27, ASPECT),
  ...circle(0.75, 0.5, 0.31, ASPECT),
];

/** Lighter artwork for scenes with many stacks: frame and rosette only. */
export const NOTE_ART_LIGHT: readonly number[] = [
  ...rect(0.04, 0.08, 0.96, 0.92),
  ...rosette(0.75, 0.5, 0.27, ASPECT, 8, 32),
];
