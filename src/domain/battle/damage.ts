import type { UnitDefinition } from '../army/unitDefinition';
import { ceilSafe, floorSafe, roundHalfUp } from '../shared/rounding';
import type { BattleStack } from './battle';
import type { BattleRules, BattleTerrain } from './battleRules';

/** Чисельність загону з пулу HP (GAME_BALANCE.md §9.3): `ceil(currentHp / unit.hp)`. */
export function stackCount(stack: Pick<BattleStack, 'currentHp'>, unit: Pick<UnitDefinition, 'hp'>): number {
  return ceilSafe(stack.currentHp / unit.hp);
}

/** Стан Shaken (§9.6): мораль не вища за поріг. */
export function isShaken(stack: Pick<BattleStack, 'morale'>, rules: BattleRules): boolean {
  return stack.morale <= rules.morale.shakenThreshold;
}

/** Броня цілі з урахуванням дії «Захист» (§9.2): ×1.5 з округленням вниз. */
export function effectiveArmor(target: Pick<BattleStack, 'defending'>, unit: Pick<UnitDefinition, 'armor'>, rules: BattleRules): number {
  return target.defending ? floorSafe(unit.armor * rules.defendArmorMultiplier) : unit.armor;
}

export interface DamageInput {
  readonly attacker: BattleStack;
  readonly attackerUnit: UnitDefinition;
  readonly target: BattleStack;
  readonly targetUnit: UnitDefinition;
  readonly attackerTerrain: BattleTerrain;
  readonly targetTerrain: BattleTerrain;
  readonly ranged: boolean;
  readonly retaliation: boolean;
  readonly flank: boolean;
}

/**
 * Шкода загону за фіксованим порядком GAME_BALANCE.md §9.3:
 * 1) за бійця `max(1, attack − floor(armor × 0.5))`; 2) × живі бійці; 3) фланг ×1.25;
 * 4) місцевість цілі ×(1 − бонус захисту); 5) висота стрільця ×1.15; 6) «Тактика» ×1.10;
 * 7) Shaken ×0.75; 8) відповідь ×0.5; 8а) стрілець у ближньому бою ×0.5 (I-26); 9) округлення, мінімум 1.
 */
export function computeDamage(input: DamageInput, rules: BattleRules): number {
  const armor = effectiveArmor(input.target, input.targetUnit, rules);
  const perFighter = Math.max(1, input.attackerUnit.attack - floorSafe(armor * rules.armorFactor));
  let damage = perFighter * stackCount(input.attacker, input.attackerUnit);
  if (input.flank && !input.ranged && !input.retaliation) damage *= rules.flankMultiplier;
  damage *= 1 - (rules.terrain[input.targetTerrain]?.defenseBonus ?? 0);
  if (input.ranged && input.attackerTerrain === 'hill' && input.targetTerrain !== 'hill') damage *= rules.heightMultiplier;
  if (input.attacker.tactics) damage *= rules.tacticsMultiplier;
  if (isShaken(input.attacker, rules)) damage *= rules.shakenMultiplier;
  if (input.retaliation) damage *= rules.retaliationMultiplier;
  if (!input.ranged && input.attackerUnit.range > 1) damage *= rules.rangedMeleeMultiplier;
  return Math.max(1, roundHalfUp(damage));
}
