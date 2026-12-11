import { strings } from '../../config/content/strings.uk';
import type { SlotView } from '../../application/queries/settlementView';
import { buildingIcon, buildingName, costText } from './format';

const t = strings.settlement;

interface SlotCardProps {
  slot: SlotView;
  unlockCost: string;
  canUnlock: boolean;
  /** Чому будувати й розчищати зараз не можна (дію ходу використано, I-28). */
  blockedReason?: string;
  onBuild: (slotId: string) => void;
  onUnlock: (slotId: string) => void;
  onAssign: (buildingId: string) => void;
  onUnassign: (buildingId: string) => void;
  onDemolish: (slot: SlotView) => void;
  /** Казарма чи кузня: відкриває вікно найму та замовлень. */
  onOpen?: (buildingId: string) => void;
  onUpgrade: (buildingId: string) => void;
}

export function SlotCard({
  slot,
  unlockCost,
  canUnlock,
  blockedReason,
  onBuild,
  onUnlock,
  onAssign,
  onUnassign,
  onDemolish,
  onOpen,
  onUpgrade,
}: SlotCardProps) {
  const label = `${t.slot} ${slot.index}`;

  if (slot.state === 'locked') {
    return (
      <article className="slot slot--locked" data-slot={slot.id} aria-label={`${label}: ${t.lockedSlot}`}>
        <span className="slot__index">{slot.index}</span>
        <div className="slot__icon" aria-hidden="true">🔒</div>
        <p className="slot__title">{t.lockedSlot}</p>
        <button type="button" className="button button--small" disabled={!canUnlock} title={blockedReason} onClick={() => onUnlock(slot.id)}>
          {t.unlock} · {unlockCost}
        </button>
      </article>
    );
  }

  if (slot.state === 'empty' || !slot.building) {
    return (
      <article className="slot slot--empty" data-slot={slot.id} aria-label={`${label}: ${t.emptySlot}`}>
        <span className="slot__index">{slot.index}</span>
        <div className="slot__icon" aria-hidden="true">🌱</div>
        <p className="slot__title">{t.emptySlot}</p>
        <button type="button" className="button button--small button--primary" title={blockedReason} onClick={() => onBuild(slot.id)}>
          {t.build}
        </button>
      </article>
    );
  }

  const building = slot.building;
  const name = buildingName(building.definitionId);
  const upgrade = building.upgrade;
  const upgradeTitle = upgrade
    ? upgrade.available
      ? upgrade.effects.map((e) => `${t.upgradeEffects[e.kind]}: ${e.from} → ${e.to}`).join(' · ')
      : upgrade.blockedBy.map((code) => strings.errors[code] ?? code)[0]
    : undefined;

  return (
    <article
      className="slot slot--building"
      data-slot={slot.id}
      data-level={building.level}
      aria-label={`${label}: ${name}`}
    >
      <span className="slot__index">{slot.index}</span>
      <div className="slot__icon" aria-hidden="true">{buildingIcon(building.definitionId)}</div>
      <p className="slot__title">{name}</p>
      <p className="slot__level">
        {t.level} {t.levelNames[building.level] ?? building.level}
      </p>
      {building.maxWorkers > 0 && (
        <div className="slot__workers" aria-label={t.workers}>
          <button
            type="button"
            className="slot__worker-button"
            aria-label={`${t.removeWorker}: ${name}`}
            disabled={!building.canRemoveWorker}
            onClick={() => onUnassign(building.id)}
          >
            −
          </button>
          <span className="slot__worker-count">
            👷 {building.workers}/{building.maxWorkers}
          </span>
          <button
            type="button"
            className="slot__worker-button"
            aria-label={`${t.addWorker}: ${name}`}
            disabled={!building.canAddWorker}
            onClick={() => onAssign(building.id)}
          >
            +
          </button>
        </div>
      )}
      {onOpen && (
        <button
          type="button"
          className="button button--small button--primary"
          aria-label={`${strings.army.open}: ${name}`}
          onClick={() => onOpen(building.id)}
        >
          {strings.army.open}
        </button>
      )}
      {building.demolishable && (
        <button
          type="button"
          className="slot__demolish"
          aria-label={`${t.demolish}: ${name}`}
          title={`${t.demolish} (${t.demolishRefund}: ${costText(building.refund)})`}
          onClick={() => onDemolish(slot)}
        >
          ✕
        </button>
      )}
      {upgrade && (
        <button
          type="button"
          className="button button--small slot__upgrade"
          aria-label={`${t.upgradeBuilding}: ${name}`}
          title={upgradeTitle}
          disabled={!upgrade.available}
          onClick={() => onUpgrade(building.id)}
        >
          ⬆ {t.levelNames[upgrade.targetLevel]} · {costText(upgrade.cost)}
        </button>
      )}
    </article>
  );
}
