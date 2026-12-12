import type { UnitDefinition } from '../army/unitDefinition';
import type { BanditUpgrade } from '../campaign/difficulty';
import { findUnitDefinition, type GameConfig } from '../config/gameConfig';
import { roundHalfUp } from '../shared/rounding';
import type { BattleStack, StackBonus } from './battle';

/** Надбавка загартованого бійця (I-28): HP — відсоток від базового з округленням P-06. */
export function stackBonus(unit: Pick<UnitDefinition, 'hp'>, upgrade: BanditUpgrade): StackBonus {
  return { hp: roundHalfUp((unit.hp * upgrade.hpPercent) / 100), attack: upgrade.attack, armor: upgrade.armor };
}

/**
 * Характеристики бійця саме цього загону — з надбавкою, якщо загін загартований.
 * Уся бойова математика бере їх звідси: чисельність рахується з HP бійця.
 */
export function battleUnit(config: GameConfig, stack: Pick<BattleStack, 'unitTypeId' | 'bonus'>): UnitDefinition | undefined {
  const unit = findUnitDefinition(config, stack.unitTypeId);
  if (!unit || !stack.bonus) return unit;
  const { hp, attack, armor } = stack.bonus;
  return { ...unit, hp: unit.hp + hp, attack: unit.attack + attack, armor: unit.armor + armor };
}
