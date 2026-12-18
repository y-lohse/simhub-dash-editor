import { createCanvas } from '@napi-rs/canvas';

export function createTestSurface(width: number, height: number) {
  const bitmap = createCanvas(width, height);
  return { bitmap, ctx: bitmap.getContext('2d') };
}
