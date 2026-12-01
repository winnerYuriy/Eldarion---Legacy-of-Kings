import { strings } from '../../config/content/strings.uk';
import type { BuildOptionView } from '../../application/queries/settlementView';
import { Window } from '../ui/Window';
import { buildingIcon, buildingName, costParts } from './format';

const t = strings.settlement;

interface BuildWindowProps {
  slotIndex: number;
  options: readonly BuildOptionView[];
  onBuild: (definitionId: string) => void;
  onClose: () => void;
}

function blockedReason(option: BuildOptionView): string | null {
  if (option.available) return null;
  if (option.blockedBy.includes('TIER_TOO_LOW')) return `${t.requiresTier} ${option.tier}`;
  const code = option.blockedBy[0];
  return (code && strings.errors[code]) ?? strings.errors['unknown'] ?? null;
}

export function BuildWindow({ slotIndex, options, onBuild, onClose }: BuildWindowProps) {
  return (
    <Window name="build" title={`${t.buildTitle} · ${t.slot} ${slotIndex}`} onClose={onClose} size="large">
      <ul className="build-list">
        {options.map((option) => {
          const reason = blockedReason(option);
          return (
            <li key={option.definitionId} className={`build-option${option.available ? '' : ' build-option--blocked'}`}>
              <span className="build-option__icon" aria-hidden="true">
                {buildingIcon(option.definitionId)}
              </span>
              <div className="build-option__info">
                <p className="build-option__name">{buildingName(option.definitionId)}</p>
                <p className="build-option__description">{strings.buildings[option.definitionId]?.description}</p>
                <p className="build-option__cost">
                  {costParts(option.cost).map((part) => (
                    <span
                      key={part.resource}
                      className={option.missing[part.resource] ? 'cost cost--missing' : 'cost'}
                      title={part.name}
                    >
                      {part.icon} {part.amount}
                    </span>
                  ))}
                  <span className="cost">
                    ⏳ {option.buildTime} {t.turnsShort}
                  </span>
                </p>
                {reason && <p className="build-option__reason">{reason}</p>}
              </div>
              <button
                type="button"
                className="button button--small button--primary"
                disabled={!option.available}
                aria-label={`${t.build}: ${buildingName(option.definitionId)}`}
                onClick={() => onBuild(option.definitionId)}
              >
                {t.build}
              </button>
            </li>
          );
        })}
      </ul>
    </Window>
  );
}
