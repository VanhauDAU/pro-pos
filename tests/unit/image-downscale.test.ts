import { describe, expect, it } from 'vitest';

import { downscaledSize } from '@client/lib/image-downscale';

describe('downscaledSize', () => {
  it('keeps images that already fit', () => {
    expect(downscaledSize(800, 600)).toEqual({ width: 800, height: 600 });
  });

  it('scales the longest side down and keeps the aspect ratio', () => {
    expect(downscaledSize(4000, 3000)).toEqual({ width: 960, height: 720 });
    expect(downscaledSize(3000, 4000)).toEqual({ width: 720, height: 960 });
  });
});
