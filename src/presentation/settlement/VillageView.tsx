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
 * Будівля без картинки показується круглою «табличкою» з емодзі й рівнем.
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
  if (slot.state === 'locked') return settlementArtUrl('plot_locked');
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
  const icon = slot.state === 'locked' ? '🌿' : building ? buildingIcon(building.definitionId) : '🌱';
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
