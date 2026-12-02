import { strings } from '../../config/content/strings.uk';
import type { ArmyView, StackView } from '../../application/queries/settlementView';
import { UnitArt } from '../ui/UnitArt';
import { unitName } from './armyFormat';

const t = strings.army;

function StackList({
  stacks,
  action,
  canAct,
  onAct,
  empty,
  keepLast = false,
}: {
  stacks: readonly StackView[];
  action: string;
  canAct: boolean;
  /** Останній загін не передається (армія героя, I-25). */
  keepLast?: boolean;
  onAct: (stackId: string) => void;
  empty: string;
}) {
  if (stacks.length === 0) return <p className="note">{empty}</p>;
  const locked = keepLast && stacks.length === 1;
  return (
    <ul className="stack-list">
      {stacks.map((stack) => (
        <li key={stack.id} className="stack-list__item" data-stack={stack.id}>
          <span className="stack-list__unit">
            <UnitArt className="unit-avatar" unitTypeId={stack.unitTypeId} />
            {unitName(stack.unitTypeId)}: <strong>{stack.count}</strong>{' '}
            <span className="note" title={t.morale}>
              · ✊ {stack.morale}
            </span>
          </span>
          {canAct && (
            <button
              type="button"
              className="button button--small"
              disabled={locked}
              title={locked ? t.heroLastStack : undefined}
              aria-label={`${action}: ${unitName(stack.unitTypeId)} ${stack.count}`}
              onClick={() => onAct(stack.id)}
            >
              {action}
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}

/** Панель «Військо» в поселенні: гарнізон, армія героя у фортеці, найм у черзі казарми, спорядження, утримання. */
export function ArmyPanel({ army, onTransfer }: { army: ArmyView; onTransfer: (stackId: string) => void }) {
  const heroPresent = army.hero?.present ?? false;
  const equipment = army.equipment.filter((e) => e.count > 0);
  return (
    <section className="panel" aria-labelledby="army-title" data-panel="army">
      <h2 id="army-title" className="panel__title">{t.title}</h2>

      <h3 className="panel__subtitle">
        {t.garrison} <span className="panel__counter">{army.garrison.length}/{army.stackLimit}</span>
      </h3>
      <div data-army="garrison">
        <StackList stacks={army.garrison} action={t.toHero} canAct={heroPresent} onAct={onTransfer} empty={t.garrisonEmpty} />
      </div>

      {army.hero && (
        <>
          <h3 className="panel__subtitle">
            {t.heroArmy} · {army.hero.name} <span className="panel__counter">{army.hero.stacks.length}/{army.stackLimit}</span>
          </h3>
          <div data-army="hero">
            {heroPresent ? (
              <StackList
                stacks={army.hero.stacks}
                action={t.toGarrison}
                canAct
                keepLast
                onAct={onTransfer}
                empty={t.heroEmpty}
              />
            ) : (
              <p className="note">{t.heroAway}</p>
            )}
          </div>
        </>
      )}

      {army.recruitmentQueue.length > 0 && (
        <p data-army="arriving">
          {t.arriving}:{' '}
          {army.recruitmentQueue
            .map(
              (order) =>
                `${unitName(order.unitTypeId)} ${order.count} (${order.turnsRemaining === null ? `⏸ ${t.paused}` : `⏳ ${order.turnsRemaining}`})`,
            )
            .join(', ')}
        </p>
      )}

      {equipment.length > 0 && (
        <p data-army="equipment">
          {t.equipmentStock}:{' '}
          {equipment.map((e) => `${strings.equipment[e.equipmentId]?.icon ?? ''} ${e.count}`).join(' · ')}
        </p>
      )}

      <p className="note" data-army="upkeep">
        {t.upkeep}: {strings.resources.food.icon} {army.upkeep.food} · {strings.resources.gold.icon} {army.upkeep.gold}
      </p>
    </section>
  );
}
