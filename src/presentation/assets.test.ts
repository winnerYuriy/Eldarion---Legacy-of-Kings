import { describe, expect, it } from 'vitest';
import { SETTLEMENT_ART, UNIT_ART, buildingArtUrl, settlementArtUrl, unitArt } from './assets';

describe('зображення юнітів', () => {
  it('перелік збігається з файлами в теці', () => {
    const files = Object.keys(import.meta.glob('/public/assets/images/units/*.webp')).map((path) => path.replace(/^.*\/|\.webp$/g, ''));
    expect(files.sort()).toEqual([...UNIT_ART].sort());
  });

  it('покращений воїн без власного зображення — базовий із зіркою', () => {
    const available = new Set(['militia', 'spearman', 'spearman_2']);
    expect(unitArt('spearman_2', undefined, available)).toEqual({ url: expect.stringMatching(/spearman_2\.webp$/) as string, starred: false });
    expect(unitArt('militia_2', undefined, available)).toEqual({ url: expect.stringMatching(/militia\.webp$/) as string, starred: true });
    expect(unitArt('militia', undefined, available)?.starred).toBe(false);
    expect(unitArt('archer_2', undefined, available)).toBeNull();
  });
});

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
