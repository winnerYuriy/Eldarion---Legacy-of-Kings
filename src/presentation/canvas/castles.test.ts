import { describe, expect, it } from 'vitest';
import { castleAtPoint, castleRect, castlesOf, hidesAny } from './castles';

const T = 50;
const square = { width: 100, height: 100 };
const opaque = () => true;

describe('замки на карті', () => {
  it('замок утричі більший за колишні 1,9 клітини й стоїть на своїй клітині', () => {
    const rect = castleRect({ x: 6, y: 18 }, T, square);
    expect(rect.width).toBeCloseTo(1.9 * 3 * T);
    expect(rect.height).toBeCloseTo(rect.width);
    expect(rect.left + rect.width / 2).toBeCloseTo(6.5 * T);
    expect(rect.top + rect.height).toBeCloseTo(19.02 * T);
  });

  it('замки — це поселення й лігво розбійників, але не копальні', () => {
    const castles = castlesOf({
      settlements: [{ id: 's', name: 'Ешфорд', owner: 'player', position: { x: 6, y: 18 } }],
      objects: [
        { id: 'lair', definitionId: 'bandit_camp', kind: 'banditCamp', position: { x: 40, y: 24 }, owner: 'enemy', guarded: false, guardEstimate: null, income: null },
        { id: 'mine', definitionId: 'site_iron', kind: 'resourceSite', position: { x: 28, y: 12 }, owner: 'enemy', guarded: false, guardEstimate: null, income: null },
      ],
    });
    expect(castles.map((c) => [c.sprite, c.position.x, c.owner])).toEqual([
      ['settlement_player', 6, 'player'],
      ['bandit_camp', 40, 'enemy'],
    ]);
  });

  const castle = { sprite: 'settlement_player', position: { x: 6, y: 18 }, owner: 'player' } as const;

  it('натискається вся картинка замку, а прозорі місця — ні', () => {
    const size = () => square;
    expect(castleAtPoint([castle], { x: 6.5 * T, y: 15 * T }, T, size, opaque)).toBe(castle);
    expect(castleAtPoint([castle], { x: 6.5 * T, y: 20 * T }, T, size, opaque)).toBeNull();
    expect(castleAtPoint([castle], { x: 10 * T, y: 18 * T }, T, size, opaque)).toBeNull();
    const rightHalf = (_: string, u: number) => u > 0.5;
    expect(castleAtPoint([castle], { x: 5 * T, y: 15 * T }, T, size, rightHalf)).toBeNull();
    expect(castleAtPoint([castle], { x: 8 * T, y: 15 * T }, T, size, rightHalf)).toBe(castle);
  });

  it('замок ховає те, що за ним, але не те, що перед ним чи поруч', () => {
    expect(hidesAny(castle, square, [{ x: 6, y: 15 }])).toBe(true);
    expect(hidesAny(castle, square, [{ x: 8, y: 17 }])).toBe(true);
    expect(hidesAny(castle, square, [{ x: 8, y: 18 }, { x: 6, y: 19 }, { x: 11, y: 15 }, { x: 6, y: 10 }])).toBe(false);
    // Посеред кроку вершник має дробову клітину.
    expect(hidesAny(castle, square, [{ x: 6, y: 17.5 }])).toBe(true);
  });
});
