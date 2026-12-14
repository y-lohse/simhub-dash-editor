import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { faceDescriptors } from './font-faces';

const fixture = (name: string) =>
  new Uint8Array(readFileSync(new URL(`../model/test-fixtures/${name}`, import.meta.url)));

// Variable and italic fonts are covered by font-faces.corpus.test.ts (Revision Endurance).
describe('faceDescriptors', () => {
  it('reads the weight class of a static font', () => {
    expect(faceDescriptors(fixture('TurretRoad-Regular.ttf'))).toEqual({
      weight: '400',
      style: 'normal',
    });
    expect(faceDescriptors(fixture('TurretRoad-Medium.ttf'))).toEqual({
      weight: '500',
      style: 'normal',
    });
  });

  it('returns null for bytes that are not a font', () => {
    expect(faceDescriptors(new Uint8Array([1, 2, 3, 4]))).toBeNull();
  });
});
