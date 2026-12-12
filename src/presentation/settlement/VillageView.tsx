import type { CSSProperties } from 'react';
import { strings } from '../../config/content/strings.uk';
import { PLOT_WIDTH, plotPosition, type PlotPosition } from '../../config/content/villageLayout';
import type { SettlementView, SlotView } from '../../application/queries/settlementView';
import { buildingArtUrl, settlementArtUrl } from '../assets';
import { buildingIcon, buildingName, levelName, plotLabel } from './format';

const t = strings.settlement;

interface VillageViewProps {
  view: SettlementView;
  onOpen: (slotId: string) => void;
}

/**
 * Мальоване село (специфікація §8): картина-тло 16:9, на ній ділянки-кнопки.
 * Закрите місце — просто трава: його контур і підписи всіх ділянок видно лише при
 * наведенні чи з клавіатури. Будівля без картинки показується круглою «табличкою» з емодзі.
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

function plotArt(slot: SlotView): string | null {
  if (slot.state === 'locked') return null;
  if (!slot.building) return settlementArtUrl('plot_empty');
  return buildingArtUrl(slot.building.definitionId, slot.building.level);
}

/** Ромб землі з центром у точці ділянки; ближчі до глядача будівлі малюються поверх дальших. */
function plotStyle({ x, y, scale = 1 }: PlotPosition): CSSProperties {
  const width = PLOT_WIDTH * 100 * scale;
  return {
    left: `${x * 100}%`,
    top: `${y * 100}%`,
    width: `${width}%`,
    marginLeft: `${-width / 2}%`,
    marginTop: `${-width / 4}%`,
    '--plot-depth': Math.round(y * 100),
  } as CSSProperties;
}

function Plot({ slot, position, onOpen }: { slot: SlotView; position: PlotPosition; onOpen: (slotId: string) => void }) {
  const art = plotArt(slot);
  const building = slot.building;
  const icon = building ? buildingIcon(building.definitionId) : '🌱';
  const title = slot.state === 'locked' ? t.lockedPlotCaption : building ? buildingName(building.definitionId) : t.emptyPlotCaption;

  return (
    <button
      type="button"
      className={`plot plot--${slot.state}`}
      data-slot={slot.id}
      data-level={building?.level}
      aria-label={plotLabel(slot)}
      style={plotStyle(position)}
      onClick={() => onOpen(slot.id)}
    >
      {slot.state === 'locked' && (
        <svg className="plot__outline" viewBox="0 0 100 50" aria-hidden="true">
          <polygon points="50,1.5 97,25 50,48.5 3,25" />
        </svg>
      )}
      {art && <img className="plot__art" src={art} alt="" />}
      {!art && slot.state !== 'locked' && (
        <span className="plot__sign" aria-hidden="true">
          {icon}
        </span>
      )}
      <span className="plot__caption" aria-hidden="true">
        {title}
        {building && (
          <span className="plot__workers">
            {t.level} {levelName(building.level)}
            {building.maxWorkers > 0 && ` · 👷 ${building.workers}/${building.maxWorkers}`}
          </span>
        )}
      </span>
    </button>
  );
}
