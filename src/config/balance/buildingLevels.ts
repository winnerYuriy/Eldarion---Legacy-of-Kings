import type { GameConfigInput } from '../../domain/config/gameConfig';

/**
 * Рівні будівель I–III (I-28, специфікація §7.2): робочі місця ×1/×1.5/×2,
 * склад +100/+200/+300, ринок 50/75/100, житло ратуші 50/75/100 за рівнем фортеці;
 * покращення до II — ціна × 1.5 + 20 каменю, до III — × 2.5 + 40 каменю + 10 заліза.
 */
export const buildingLevels = {
  maxLevel: 3,
  workerFactor: [1, 1.5, 2],
  storageFactor: [1, 2, 3],
  marketLimitFactor: [1, 1.5, 2],
  housingFactorByTier: [1, 1.5, 2, 2],
  upgradeCostFactor: [1.5, 2.5],
  upgradeExtraCost: [{ stone: 20 }, { stone: 40, iron: 10 }],
} satisfies GameConfigInput['buildingLevels'];
