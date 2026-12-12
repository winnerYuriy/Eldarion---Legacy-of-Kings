import { describe, expect, it } from 'vitest';
import { SETTLEMENT_ART, buildingArtUrl, settlementArtUrl } from './assets';

describe('картинки поселення (специфікація §8)', () => {
  it('без картинки — null, з картинкою — шлях до webp', () => {
    expect(settlementArtUrl('market_1', new Set())).toBeNull();
    expect(settlementArtUrl('farm_1', new Set(['farm_1']))).toMatch(/assets\/images\/settlement\/farm_1\.webp$/);
  });

  it('перелік ключів збігається з файлами в теці', () => {
    const files = Object.keys(import.meta.glob('/public/assets/images/settlement/*.webp')).map((path) => path.replace(/^.*\/|\.webp$/g, ''));
    expect(files.sort()).toEqual([...SETTLEMENT_ART].sort());
  });

  it('поки немає картинки свого рівня, будівля показує найближчий нижчий', () => {
    const available = new Set(['farm_1', 'forge_2']);
    expect(buildingArtUrl('farm', 3, available)).toMatch(/farm_1\.webp$/);
    expect(buildingArtUrl('forge', 2, available)).toMatch(/forge_2\.webp$/);
    expect(buildingArtUrl('forge', 1, available)).toBeNull();
  });
});
