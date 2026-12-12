import { strings } from '../../config/content/strings.uk';
import type { BuildingUpgradeView, SlotBuildingView } from '../../application/queries/settlementView';
import type { DomainErrorCode } from '../../domain/shared/errors';
import { Window } from '../ui/Window';
import { buildingName, costParts, costText, levelName } from './format';

const t = strings.settlement;

/** Постійні причини (рівень фортеці, найвищий рівень) — перед тимчасовими (дія ходу, ресурси). */
const PERMANENT: readonly DomainErrorCode[] = ['TIER_TOO_LOW', 'MAX_LEVEL_REACHED', 'BUILDING_NOT_UPGRADEABLE', 'BUILDING_NOT_ACTIVE'];

function reasons(upgrade: BuildingUpgradeView): string {
  const ordered = [...upgrade.blockedBy].sort((a, b) => Number(!PERMANENT.includes(a)) - Number(!PERMANENT.includes(b)));
  return [...new Set(ordered.map((code) => strings.errors[code] ?? code))].join(' · ');
}

interface BuildingWindowProps {
  building: SlotBuildingView;
  /** Казарма чи кузня: має вікно найму та замовлень. */
  workshop: boolean;
  onAssign: () => void;
  onUnassign: () => void;
  onUpgrade: () => void;
  onOpenWorkshop: () => void;
  onDemolish: () => void;
  onClose: () => void;
}

/** Вікно будівлі на ділянці села (специфікація §8): працівники, покращення, майстерня, знесення. */
export function BuildingWindow({
  building,
  workshop,
  onAssign,
  onUnassign,
  onUpgrade,
  onOpenWorkshop,
  onDemolish,
  onClose,
}: BuildingWindowProps) {
  const name = buildingName(building.definitionId);
  const upgrade = building.upgrade;
  const noUpgradeText =
    building.level >= 3 ? t.noUpgrade : building.definitionId === 'town_hall' ? strings.errors.BUILDING_NOT_UPGRADEABLE : t.upgradeLater;

  return (
    <Window
      name="building"
      initialFocus="dialog"
      title={`${name} · ${t.level} ${levelName(building.level)}`}
      onClose={onClose}
      footer={
        <>
          {workshop && (
            <button type="button" className="button button--primary" aria-label={`${strings.army.open}: ${name}`} onClick={onOpenWorkshop}>
              {strings.army.open}
            </button>
          )}
          {building.demolishable && (
            <button
              type="button"
              className="button button--danger"
              aria-label={`${t.demolish}: ${name}`}
              title={`${t.demolishRefund}: ${costText(building.refund) || '—'}`}
              onClick={onDemolish}
            >
              {t.demolish}
            </button>
          )}
        </>
      }
    >
      <p className="note">{strings.buildings[building.definitionId]?.description}</p>

      {building.maxWorkers > 0 && (
        <div className="workers-row" aria-label={t.workers}>
          <span>{t.workers}</span>
          <button
            type="button"
            className="worker-button"
            aria-label={`${t.removeWorker}: ${name}`}
            disabled={!building.canRemoveWorker}
            onClick={onUnassign}
          >
            −
          </button>
          <span className="workers-row__count">
            👷 {building.workers}/{building.maxWorkers}
          </span>
          <button
            type="button"
            className="worker-button"
            aria-label={`${t.addWorker}: ${name}`}
            disabled={!building.canAddWorker}
            onClick={onAssign}
          >
            +
          </button>
        </div>
      )}

      <h3 className="building-window__heading">{t.upgradeSection}</h3>
      {upgrade ? (
        <div className="building-window__upgrade">
          {upgrade.effects.length > 0 && (
            <ul className="building-window__effects">
              {upgrade.effects.map((effect) => (
                <li key={effect.kind}>
                  {t.upgradeEffects[effect.kind]}: {effect.from} → {effect.to}
                </li>
              ))}
            </ul>
          )}
          <p className="build-option__cost">
            {costParts(upgrade.cost).map((part) => (
              <span key={part.resource} className={upgrade.missing[part.resource] ? 'cost cost--missing' : 'cost'} title={part.name}>
                {part.icon} {part.amount}
              </span>
            ))}
          </p>
          {!upgrade.available && <p className="build-option__reason">{reasons(upgrade)}</p>}
          <button
            type="button"
            className="button button--primary"
            aria-label={`${t.upgradeBuilding}: ${name}`}
            disabled={!upgrade.available}
            onClick={onUpgrade}
          >
            ⬆ {t.upgradeBuilding} → {levelName(upgrade.targetLevel)}
          </button>
        </div>
      ) : (
        <p className="note">{noUpgradeText}</p>
      )}
    </Window>
  );
}
