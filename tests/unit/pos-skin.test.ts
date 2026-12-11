import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { claimPosSkin } from '@client/features/pos/pos-skin';

describe('POS skin attribute', () => {
  const dataset: Record<string, string> = {};
  beforeEach(() => {
    (globalThis as { document?: unknown }).document = { documentElement: { dataset } };
  });
  afterEach(() => {
    delete dataset['posSkin'];
    delete (globalThis as { document?: unknown }).document;
  });

  it('survives the next screen mounting before the previous one cleans up', () => {
    const areas = claimPosSkin('christmas');
    const editor = claimPosSkin('christmas');
    areas();
    expect(dataset['posSkin']).toBe('christmas');
    const areasAgain = claimPosSkin('christmas');
    editor();
    expect(dataset['posSkin']).toBe('christmas');
    areasAgain();
    expect(dataset['posSkin']).toBeUndefined();
  });

  it('ignores a repeated release and falls back to another claimed skin', () => {
    const christmas = claimPosSkin('christmas');
    const tet = claimPosSkin('tet');
    tet();
    tet();
    expect(dataset['posSkin']).toBe('christmas');
    christmas();
    expect(dataset['posSkin']).toBeUndefined();
  });
});
