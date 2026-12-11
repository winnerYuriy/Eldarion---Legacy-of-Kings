import { describe, expect, it } from 'vitest';
import { settlementArtUrl } from './assets';

describe('картинки поселення (специфікація §8)', () => {
  it('без картинки — null, з картинкою — шлях до webp', () => {
    expect(settlementArtUrl('farm_1')).toBeNull();
    expect(settlementArtUrl('village_bg')).toBeNull();
    expect(settlementArtUrl('farm_1', new Set(['farm_1']))).toMatch(/assets\/images\/settlement\/farm_1\.webp$/);
  });
});
