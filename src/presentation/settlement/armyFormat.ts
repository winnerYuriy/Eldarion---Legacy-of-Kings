import { strings } from '../../config/content/strings.uk';
import { baseUnitId } from '../assets';
import type { ResourceBundle } from '../../domain/economy/resources';

/** Вартість N одиниць для підпису кнопки (лише відображення; списує домен). */
export function scaleCost(cost: ResourceBundle, count: number): ResourceBundle {
  return Object.fromEntries(Object.entries(cost).map(([type, amount]) => [type, (amount ?? 0) * count])) as ResourceBundle;
}

export function unitName(unitTypeId: string): string {
  return strings.units[unitTypeId] ?? unitTypeId;
}

const UNIT_ICONS: Readonly<Record<string, string>> = {
  militia: '🪓',
  spearman: '🔱',
  archer: '🏹',
  swordsman: '⚔️',
  crossbowman: '🎯',
  shieldbearer: '🛡️',
};

/** Значок юніта — там, де немає зображення. */
export function unitIcon(unitTypeId: string): string {
  return UNIT_ICONS[baseUnitId(unitTypeId)] ?? '⚑';
}
