import { strings } from '../../config/content/strings.uk';
import type { SlotBuildingView } from '../../application/queries/settlementView';
import { Window } from '../ui/Window';
import { buildingName, costText } from './format';

const t = strings.settlement;

interface DemolishWindowProps {
  building: SlotBuildingView;
  onConfirm: () => void;
  onClose: () => void;
}

export function DemolishWindow({ building, onConfirm, onClose }: DemolishWindowProps) {
  return (
    <Window
      name="demolish"
      title={t.demolishTitle}
      onClose={onClose}
      size="small"
      footer={
        <>
          <button type="button" className="button" onClick={onClose}>
            {strings.common.cancel}
          </button>
          <button type="button" className="button button--danger" onClick={onConfirm}>
            {t.demolish}
          </button>
        </>
      }
    >
      <p className="exit-question">{buildingName(building.definitionId)}</p>
      <p>
        {t.demolishRefund}: {costText(building.refund) || '—'}
      </p>
      <p className="note">{t.demolishNote}</p>
      {building.pendingOrders > 0 && (
        <p className="build-option__reason" data-warning="orders">
          ⚠ {t.demolishOrders}: {building.pendingOrders}. {t.demolishOrdersNote}
        </p>
      )}
    </Window>
  );
}
