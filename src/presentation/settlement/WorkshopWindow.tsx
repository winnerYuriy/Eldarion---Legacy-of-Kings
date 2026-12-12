import { useState } from 'react';
import { strings } from '../../config/content/strings.uk';
import {
  orderTurns,
  type ArmyView,
  type RecipeView,
  type RecruitOptionView,
  type StackUpgradeView,
  type WorkshopView,
} from '../../application/queries/settlementView';
import { scaleCost, unitName } from './armyFormat';
import { Window } from '../ui/Window';
import { UnitArt } from '../ui/UnitArt';
import { buildingIcon, buildingName, costText } from './format';
import { Stepper } from './Stepper';

const t = strings.army;
const ts = strings.settlement;

interface WorkshopWindowProps {
  workshop: WorkshopView;
  army: ArmyView;
  run: (command: Record<string, unknown>) => boolean;
  onClose: () => void;
}

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), Math.max(min, max));

function recruitReason(option: Pick<RecruitOptionView, 'available' | 'blockedBy' | 'missingBuildings'> & { tier?: number }): string | null {
  if (option.available) return null;
  if (option.blockedBy.includes('TIER_TOO_LOW')) return `${ts.requiresTier} ${option.tier}`;
  if (option.missingBuildings.length > 0) return `${t.requires}: ${option.missingBuildings.map(buildingName).join(', ')}`;
  const code = option.blockedBy[0];
  return (code && strings.errors[code]) ?? strings.errors['unknown'] ?? null;
}

/** Загони у фортеці, які казарма II+ може перевчити (I-28). */
function StackUpgrades({ upgrades, onUpgrade }: { upgrades: readonly StackUpgradeView[]; onUpgrade: (stackId: string) => void }) {
  return (
    <section className="workshop__section" aria-labelledby="stack-upgrades-title" data-panel="stack-upgrades">
      <h3 id="stack-upgrades-title" className="workshop__title">{t.stackUpgradesTitle}</h3>
      <p className="note">{upgrades.length > 0 ? t.stackUpgradesHint : t.stackUpgradesEmpty}</p>
      <ul className="build-list">
        {upgrades.map((upgrade) => {
          const reason = recruitReason(upgrade);
          return (
            <li
              key={upgrade.stackId}
              className={`build-option${upgrade.available ? '' : ' build-option--blocked'}`}
              data-upgrade-stack={upgrade.stackId}
            >
              <UnitArt className="unit-figure" unitTypeId={upgrade.targetUnitTypeId} />
              <div className="build-option__info">
                <p className="build-option__name">
                  {unitName(upgrade.unitTypeId)} {upgrade.count} → {unitName(upgrade.targetUnitTypeId)}
                </p>
                <p className="note">{upgrade.army === 'hero' ? t.heroArmy : t.garrison}</p>
                <p className="unit-stats">
                  {(['hp', 'attack', 'armor', 'range'] as const)
                    .filter((stat) => upgrade.to[stat] !== upgrade.from[stat])
                    .map((stat) => (
                      <span key={stat} title={t.stats[stat]}>
                        {t.statIcons[stat]} {upgrade.from[stat]} → {upgrade.to[stat]}
                      </span>
                    ))}
                </p>
                {reason && <p className="build-option__reason">{reason}</p>}
              </div>
              <div className="workshop__action">
                <button
                  type="button"
                  className="button button--small button--primary"
                  disabled={!upgrade.available}
                  aria-label={`${t.upgradeStack}: ${unitName(upgrade.unitTypeId)} ${upgrade.count}`}
                  onClick={() => onUpgrade(upgrade.stackId)}
                >
                  ⬆ {t.upgradeStack} · {costText(upgrade.cost)}
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Вікно казарми чи кузні: найм (лише казарма), замовлення спорядження й черга будівлі. */
export function WorkshopWindow({ workshop, army, run, onClose }: WorkshopWindowProps) {
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const name = buildingName(workshop.definitionId);

  return (
    <Window name={workshop.definitionId} title={`${buildingIcon(workshop.definitionId)} ${name}`} onClose={onClose} size="large">
      {workshop.recruits && (
        <section className="workshop__section" aria-labelledby="recruit-title">
          <h3 id="recruit-title" className="workshop__title">{t.recruitTitle}</h3>
          <p className="note">{t.recruitHint}</p>
          <ul className="build-list">
            {army.recruitOptions.map((option) => {
              const name = unitName(option.unitTypeId);
              const count = clamp(counts[option.unitTypeId] ?? army.minRecruitCount, army.minRecruitCount, option.maxCount);
              const reason = recruitReason(option);
              return (
                <li
                  key={option.unitTypeId}
                  className={`build-option${option.available ? '' : ' build-option--blocked'}`}
                  data-unit={option.unitTypeId}
                >
                  <UnitArt className="unit-figure" unitTypeId={option.unitTypeId} />
                  <div className="build-option__info">
                    <p className="build-option__name">{name}</p>
                    <p className="unit-stats">
                      {(['hp', 'attack', 'armor', 'movement', 'range'] as const).map((stat) => (
                        <span key={stat} title={t.stats[stat]}>
                          {t.statIcons[stat]} {option[stat]}
                        </span>
                      ))}
                    </p>
                    <p className="build-option__cost">
                      <span className="cost">
                        {costText(option.recruitCost)} {t.perSoldier}
                      </span>
                      {option.equipmentId && (
                        <span className={option.equipmentStock < army.minRecruitCount ? 'cost cost--missing' : 'cost'}>
                          {strings.equipment[option.equipmentId]?.icon} {strings.equipment[option.equipmentId]?.name} ·{' '}
                          {t.inStock} {option.equipmentStock}
                        </span>
                      )}
                    </p>
                    {reason && <p className="build-option__reason">{reason}</p>}
                  </div>
                  <div className="workshop__action">
                    <Stepper
                      value={count}
                      min={army.minRecruitCount}
                      max={option.maxCount}
                      label={name}
                      onChange={(value) => setCounts((c) => ({ ...c, [option.unitTypeId]: value }))}
                    />
                    <button
                      type="button"
                      className="button button--small button--primary"
                      disabled={!option.available}
                      aria-label={`${t.recruit}: ${name}`}
                      onClick={() => run({ type: 'QueueRecruitment', unitTypeId: option.unitTypeId, count })}
                    >
                      {t.recruit} {option.available ? count : ''}
                      {option.available && ` · ${costText(scaleCost(option.recruitCost, count))}`}
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {workshop.recruits && army.upgradesStacks && (
        <StackUpgrades upgrades={army.stackUpgrades} onUpgrade={(stackId) => run({ type: 'UpgradeStack', stackId })} />
      )}

      <section className="workshop__section" aria-labelledby="recipes-title">
        <h3 id="recipes-title" className="workshop__title">
          {t.recipesTitle} <span className="panel__counter">👷 {t.workers}: {workshop.workers}</span>
        </h3>
        {workshop.workers === 0 ? (
          <p className="build-option__reason">{t.noWorkers}</p>
        ) : (
          <p className="note">{t.craftingNote}</p>
        )}
        <ul className="build-list">
          {workshop.recipes.map((recipe: RecipeView) => {
            const item = strings.equipment[recipe.equipmentId];
            const itemName = item?.name ?? recipe.equipmentId;
            const quantity = clamp(quantities[recipe.equipmentId] ?? 1, 1, recipe.maxQuantity);
            const canOrder = workshop.workers > 0 && !workshop.queueFull && recipe.maxQuantity >= 1;
            const turns = orderTurns(recipe.time, quantity, workshop.workers);
            return (
              <li
                key={recipe.equipmentId}
                className={`build-option${canOrder ? '' : ' build-option--blocked'}`}
                data-recipe={recipe.equipmentId}
              >
                <span className="build-option__icon" aria-hidden="true">{item?.icon}</span>
                <div className="build-option__info">
                  <p className="build-option__name">{itemName}</p>
                  <p className="build-option__cost">
                    <span className="cost">
                      {costText(recipe.cost)} {t.perItem}
                    </span>
                    <span className="cost">
                      ⏳ {recipe.time} {ts.turnsShort}
                    </span>
                    <span className="cost">
                      {t.inStock}: {recipe.stock}
                    </span>
                  </p>
                  {workshop.queueFull && <p className="build-option__reason">{strings.errors['QUEUE_FULL']}</p>}
                </div>
                <div className="workshop__action">
                  <Stepper
                    value={quantity}
                    min={1}
                    max={canOrder ? recipe.maxQuantity : 0}
                    label={itemName}
                    onChange={(value) => setQuantities((q) => ({ ...q, [recipe.equipmentId]: value }))}
                  />
                  <button
                    type="button"
                    className="button button--small button--primary"
                    disabled={!canOrder}
                    aria-label={`${t.order}: ${itemName}`}
                    onClick={() =>
                      run({ type: 'QueueEquipment', buildingId: workshop.buildingId, equipmentId: recipe.equipmentId, quantity })
                    }
                  >
                    {t.order} {canOrder ? `${quantity} · ${costText(scaleCost(recipe.cost, quantity))} · ⏳ ${turns}` : ''}
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      <section className="workshop__section" aria-labelledby="orders-title" data-panel="orders">
        <h3 id="orders-title" className="workshop__title">
          {t.ordersTitle} <span className="panel__counter">{workshop.queue.length}/{workshop.queueLimit}</span>
        </h3>
        {workshop.queue.length === 0 ? (
          <p className="note">{t.ordersEmpty}</p>
        ) : (
          <ol className="queue">
            {workshop.queue.map((order) => (
              <li
                key={order.id}
                className={order.inProgress ? 'queue__item queue__item--active' : 'queue__item'}
                data-order={order.kind}
              >
                <span>
                  {order.kind === 'equipment'
                    ? `${strings.equipment[order.itemId]?.icon ?? ''} ${strings.equipment[order.itemId]?.name ?? order.itemId}`
                    : `🪖 ${unitName(order.itemId)}`}{' '}
                  × {order.amount}
                </span>
                <span className="queue__turns">{order.turnsRemaining === null ? `⏸ ${t.paused}` : `⏳ ${order.turnsRemaining}`}</span>
              </li>
            ))}
          </ol>
        )}
      </section>
    </Window>
  );
}
