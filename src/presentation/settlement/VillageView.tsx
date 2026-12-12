import { strings } from '../../config/content/strings.uk';
import { plotPosition, type PlotPosition } from '../../config/content/villageLayout';
import type { SettlementView, SlotView } from '../../application/queries/settlementView';
import { settlementArtUrl } from '../assets';
import { buildingIcon, buildingName, levelName, plotLabel } from './format';

const t = strings.settlement;

interface VillageViewProps {
  view: SettlementView;
  onOpen: (slotId: string) => void;
}

/**
 * Мальоване село (специфікація §8): картина-тло 16:9, на ній ділянки-кнопки.
 * Поки картинок немає, тло — зелена галявина, а ділянки — круглі «таблички».
 */
export function VillageView({ view, onOpen }: VillageViewProps) {
  const background = settlementArtUrl('village_bg');
  return (
    <div className="village-scroll">
      <div
        className={background ? 'village' : 'village village--placeholder'}
        style={background ? { backgroundImage: `url(${background})` } : undefined}
      >
        {view.slots.map((slot) => {
          const position = plotPosition(slot.index);
          return position ? <Plot key={slot.id} slot={slot} position={position} onOpen={onOpen} /> : null;
        })}
      </div>
    </div>
  );
}

function artKey(slot: SlotView): string {
  if (slot.state === 'locked') return 'plot_locked';
  if (!slot.building) return 'plot_empty';
  return `${slot.building.definitionId}_${slot.building.level}`;
}

function Plot({ slot, position, onOpen }: { slot: SlotView; position: PlotPosition; onOpen: (slotId: string) => void }) {
  const art = settlementArtUrl(artKey(slot));
  const building = slot.building;
  const icon = slot.state === 'locked' ? '🌿' : building ? buildingIcon(building.definitionId) : '🌱';
  const title = slot.state === 'locked' ? t.lockedPlotCaption : building ? buildingName(building.definitionId) : t.emptyPlotCaption;

  return (
    <button
      type="button"
      className={`plot plot--${slot.state}`}
      data-slot={slot.id}
      data-level={building?.level}
      aria-label={plotLabel(slot)}
      style={{ left: `${position.x * 100}%`, top: `${position.y * 100}%` }}
      onClick={() => onOpen(slot.id)}
    >
      {art ? (
        <img className="plot__art" src={art} alt="" />
      ) : (
        <span className="plot__sign" aria-hidden="true">
          {icon}
          {building && <span className="plot__level">{levelName(building.level)}</span>}
        </span>
      )}
      <span className="plot__caption" aria-hidden="true">
        {title}
        {building && (
          <span className="plot__workers">
            {levelName(building.level)}
            {building.maxWorkers > 0 && ` · 👷 ${building.workers}/${building.maxWorkers}`}
          </span>
        )}
      </span>
    </button>
  );
}
