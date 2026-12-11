import { useState } from 'react';
import { strings } from '../../config/content/strings.uk';
import type { SettlementView, SlotView } from '../../application/queries/settlementView';
import type { TurnReport } from '../../application/turn/endTurn';
import type { ResourceType } from '../../domain/economy/resources';
import { ArmyPanel } from './ArmyPanel';
import { BuildWindow } from './BuildWindow';
import { WorkshopWindow } from './WorkshopWindow';
import { DemolishWindow } from './DemolishWindow';
import { costText } from './format';
import { ConstructionStatus, MarketPanel, TurnReportPanel, UpgradePanel } from './SidePanels';
import { SlotCard } from './SlotCard';

const t = strings.settlement;

interface SettlementPanelProps {
  view: SettlementView;
  lastReport: TurnReport | null;
  run: (command: Record<string, unknown>) => boolean;
}

/** Вкладка «Поселення» (Етапи 3, 5): слоти, будівництво, працівники, військо, рівень, ринок. */
export function SettlementPanel({ view, lastReport, run }: SettlementPanelProps) {
  const [buildSlot, setBuildSlot] = useState<SlotView | null>(null);
  const [demolishSlot, setDemolishSlot] = useState<SlotView | null>(null);
  const [workshopId, setWorkshopId] = useState<string | null>(null);
  const workshop = view.army.workshops.find((w) => w.buildingId === workshopId);
  const workshopIds = new Set(view.army.workshops.map((w) => w.buildingId));

  return (
    <div className="settlement-layout">
      <section className="slots-panel" aria-labelledby="slots-title">
        <h2 id="slots-title" className="panel__title">{t.slotsTitle}</h2>
        <ConstructionStatus view={view} />
        <div className="slots">
          {view.slots.map((slot) => (
            <SlotCard
              key={slot.id}
              slot={slot}
              unlockCost={costText(view.unlock.cost)}
              canUnlock={view.unlock.affordable}
              blockedReason={view.constructionAvailable ? undefined : strings.errors.ALREADY_BUILT_THIS_TURN}
              onBuild={() => setBuildSlot(slot)}
              onUnlock={(slotId) => run({ type: 'UnlockSlot', slotId })}
              onAssign={(buildingId) => run({ type: 'AssignWorker', buildingId, count: 1 })}
              onUnassign={(buildingId) => run({ type: 'UnassignWorker', buildingId, count: 1 })}
              onDemolish={setDemolishSlot}
              onOpen={slot.building && workshopIds.has(slot.building.id) ? setWorkshopId : undefined}
              onUpgrade={(buildingId) => run({ type: 'UpgradeBuilding', buildingId })}
            />
          ))}
        </div>
      </section>

      <aside className="side-panels">
        <TurnReportPanel report={lastReport} settlementId={view.id} />
        <ArmyPanel army={view.army} onTransfer={(stackId) => run({ type: 'TransferStack', stackId })} />
        <UpgradePanel view={view} onUpgrade={() => run({ type: 'UpgradeSettlement' })} />
        <MarketPanel
          view={view}
          onTrade={(resource: ResourceType, direction, quantity) => run({ type: 'TradeResource', resource, direction, quantity })}
        />
      </aside>

      {buildSlot && (
        <BuildWindow
          slotIndex={buildSlot.index}
          options={view.buildOptions}
          onClose={() => setBuildSlot(null)}
          onBuild={(definitionId) => {
            if (run({ type: 'StartConstruction', slotId: buildSlot.id, definitionId })) setBuildSlot(null);
          }}
        />
      )}

      {workshop && <WorkshopWindow workshop={workshop} army={view.army} run={run} onClose={() => setWorkshopId(null)} />}

      {demolishSlot?.building && (
        <DemolishWindow
          building={demolishSlot.building}
          onClose={() => setDemolishSlot(null)}
          onConfirm={() => {
            if (demolishSlot.building && run({ type: 'DemolishBuilding', buildingId: demolishSlot.building.id })) {
              setDemolishSlot(null);
            }
          }}
        />
      )}
    </div>
  );
}
