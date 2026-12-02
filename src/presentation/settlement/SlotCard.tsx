import { strings } from '../../config/content/strings.uk';
import type { SlotView } from '../../application/queries/settlementView';
import { buildingIcon, buildingName, costText, turnsLeftText } from './format';

const t = strings.settlement;

interface SlotCardProps {
  slot: SlotView;
  unlockCost: string;
  canUnlock: boolean;
  onBuild: (slotId: string) => void;
  onUnlock: (slotId: string) => void;
  onAssign: (buildingId: string) => void;
  onUnassign: (buildingId: string) => void;
  onDemolish: (slot: SlotView) => void;
  /** Казарма чи кузня: відкриває вікно найму та замовлень. */
  onOpen?: (buildingId: string) => void;
}

export function SlotCard({ slot, unlockCost, canUnlock, onBuild, onUnlock, onAssign, onUnassign, onDemolish, onOpen }: SlotCardProps) {
  const label = `${t.slot} ${slot.index}`;

  if (slot.state === 'locked') {
    return (
      <article className="slot slot--locked" data-slot={slot.id} aria-label={`${label}: ${t.lockedSlot}`}>
        <span className="slot__index">{slot.index}</span>
        <div className="slot__icon" aria-hidden="true">🔒</div>
        <p className="slot__title">{t.lockedSlot}</p>
        {slot.unlockQueued ? (
          <p className="slot__status">{t.unlockQueued}…</p>
        ) : (
          <button type="button" className="button button--small" disabled={!canUnlock} onClick={() => onUnlock(slot.id)}>
            {t.unlock} · {unlockCost}
          </button>
        )}
      </article>
    );
  }

  if (slot.state === 'empty' || !slot.building) {
    return (
      <article className="slot slot--empty" data-slot={slot.id} aria-label={`${label}: ${t.emptySlot}`}>
        <span className="slot__index">{slot.index}</span>
        <div className="slot__icon" aria-hidden="true">🌱</div>
        <p className="slot__title">{t.emptySlot}</p>
        <button type="button" className="button button--small button--primary" onClick={() => onBuild(slot.id)}>
          {t.build}
        </button>
      </article>
    );
  }

  const building = slot.building;
  const name = buildingName(building.definitionId);
  const constructing = building.status === 'constructing';

  return (
    <article
      className={`slot slot--building${constructing ? ' slot--constructing' : ''}`}
      data-slot={slot.id}
      aria-label={`${label}: ${name}`}
    >
      <span className="slot__index">{slot.index}</span>
      <div className="slot__icon" aria-hidden="true">{buildingIcon(building.definitionId)}</div>
      <p className="slot__title">{name}</p>
      {constructing ? (
        <p className="slot__status">
          🔨 {t.constructing}, {turnsLeftText(building.turnsRemaining)}
        </p>
      ) : (
        <>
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
        </>
      )}
    </article>
  );
}
