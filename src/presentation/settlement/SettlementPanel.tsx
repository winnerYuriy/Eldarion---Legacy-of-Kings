import { useState } from 'react';
import { strings } from '../../config/content/strings.uk';
import type { SettlementView, SlotView } from '../../application/queries/settlementView';
import type { TurnReport } from '../../application/turn/endTurn';
import type { ResourceType } from '../../domain/economy/resources';
import { BuildWindow } from './BuildWindow';
import { DemolishWindow } from './DemolishWindow';
import { costText } from './format';
import { MarketPanel, QueuePanel, TurnReportPanel, UpgradePanel, type CompletedTask } from './SidePanels';
import { SlotCard } from './SlotCard';

const t = strings.settlement;

interface SettlementPanelProps {
  view: SettlementView;
  lastReport: TurnReport | null;
  describeTask: (task: CompletedTask) => string;
  run: (command: Record<string, unknown>) => boolean;
}

/** Вкладка «Поселення» (Етап 3): слоти, будівництво, працівники, рівень, ринок. */
export function SettlementPanel({ view, lastReport, describeTask, run }: SettlementPanelProps) {
  const [buildSlot, setBuildSlot] = useState<SlotView | null>(null);
  const [demolishSlot, setDemolishSlot] = useState<SlotView | null>(null);

  return (
    <div className="settlement-layout">
      <section className="slots-panel" aria-labelledby="slots-title">
        <h2 id="slots-title" className="panel__title">{t.slotsTitle}</h2>
        <div className="slots">
          {view.slots.map((slot) => (
            <SlotCard
              key={slot.id}
              slot={slot}
              unlockCost={costText(view.unlock.cost)}
              canUnlock={view.unlock.affordable}
              onBuild={() => setBuildSlot(slot)}
              onUnlock={(slotId) => run({ type: 'UnlockSlot', slotId })}
              onAssign={(buildingId) => run({ type: 'AssignWorker', buildingId, count: 1 })}
              onUnassign={(buildingId) => run({ type: 'UnassignWorker', buildingId, count: 1 })}
              onDemolish={setDemolishSlot}
            />
          ))}
        </div>
      </section>

      <aside className="side-panels">
        <TurnReportPanel report={lastReport} settlementId={view.id} describeTask={describeTask} />
        <QueuePanel view={view} />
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
