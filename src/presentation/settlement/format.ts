import { strings } from '../../config/content/strings.uk';
import type { SlotView } from '../../application/queries/settlementView';
import type { ResourceBundle, ResourceType } from '../../domain/economy/resources';
import type { DomainError } from '../../domain/shared/errors';

const RESOURCE_ORDER: readonly ResourceType[] = ['gold', 'wood', 'stone', 'iron', 'food'];

export interface CostPart {
  readonly resource: ResourceType;
  readonly icon: string;
  readonly name: string;
  readonly amount: number;
}

/** Складники вартості в постійному порядку ресурсів. */
export function costParts(bundle: ResourceBundle): CostPart[] {
  return RESOURCE_ORDER.flatMap((resource) => {
    const amount = bundle[resource];
    if (!amount) return [];
    const { icon, name } = strings.resources[resource];
    return [{ resource, icon, name, amount }];
  });
}

/** «🪙 140 · 🪵 50» — коротка вартість для кнопок і повідомлень. */
export function costText(bundle: ResourceBundle): string {
  return costParts(bundle)
    .map((part) => `${part.icon} ${part.amount}`)
    .join(' · ');
}

/** Українське відмінювання за числом: 1 хід, 2 ходи, 5 ходів, 11 ходів, 21 хід. */
export function plural(count: number, one: string, few: string, many: string): string {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
  return many;
}

export function buildingName(definitionId: string): string {
  return strings.buildings[definitionId]?.name ?? definitionId;
}

export function buildingIcon(definitionId: string): string {
  return strings.buildings[definitionId]?.icon ?? '🏠';
}

/** Повідомлення для гравця з доменних помилок (TECHNICAL_DESIGN.md §11). */
export function errorMessage(errors: readonly DomainError[]): string {
  const [first] = errors;
  if (!first) return strings.errors['unknown'] ?? '';
  const base = strings.errors[first.code] ?? strings.errors['unknown'] ?? first.code;
  const missing = first.details?.['missing'];
  if (first.code === 'INSUFFICIENT_RESOURCES' && missing && typeof missing === 'object') {
    return `${base}: ${costText(missing as ResourceBundle)}`;
  }
  return base;
}

/** Римський рівень будівлі: I, II, III. */
export function levelName(level: number): string {
  return strings.settlement.levelNames[level] ?? String(level);
}

/** Підпис ділянки для читачів екрана: номер, стан або будівля з рівнем і працівниками. */
export function plotLabel(slot: SlotView): string {
  const prefix = `${strings.settlement.plot} ${slot.index}`;
  if (slot.state === 'locked') return `${prefix}: ${strings.settlement.lockedSlot}`;
  if (!slot.building) return `${prefix}: ${strings.settlement.emptySlot}`;
  const building = slot.building;
  const workers = building.maxWorkers > 0 ? `, ${strings.settlement.plotWorkers} ${building.workers}/${building.maxWorkers}` : '';
  return `${prefix}: ${buildingName(building.definitionId)}, ${strings.settlement.plotLevel} ${levelName(building.level)}${workers}`;
}

