import { useState } from 'react';
import { strings } from '../../config/content/strings.uk';
import type { SettlementView, SlotView } from '../../application/queries/settlementView';
import type { TurnReport } from '../../application/turn/endTurn';
import type { ResourceType } from '../../domain/economy/resources';
import { ArmyPanel } from './ArmyPanel';
import { BuildWindow } from './BuildWindow';
import { BuildingWindow } from './BuildingWindow';
import { DemolishWindow } from './DemolishWindow';
import { ConstructionStatus, MarketPanel, TurnReportPanel, UpgradePanel } from './SidePanels';
import { UnlockWindow } from './UnlockWindow';
import { VillageView } from './VillageView';
import { WorkshopWindow } from './WorkshopWindow';

const t = strings.settlement;

interface SettlementPanelProps {
  view: SettlementView;
  lastReport: TurnReport | null;
  run: (command: Record<string, unknown>) => boolean;
}

/**
 * Вкладка «Поселення»: мальоване село (специфікація §8), військо, рівень фортеці, ринок.
 * Клік на ділянку відкриває одне вікно: розчистку, будівництво або вікно будівлі.
 * Вікна читають ділянку з поточного `view`, тож після дії показують свіжі дані.
 */
export function SettlementPanel({ view, lastReport, run }: SettlementPanelProps) {
  const [openSlotId, setOpenSlotId] = useState<string | null>(null);
  const [demolishSlot, setDemolishSlot] = useState<SlotView | null>(null);
  const [workshopId, setWorkshopId] = useState<string | null>(null);
  const workshop = view.army.workshops.find((w) => w.buildingId === workshopId);
  const workshopIds = new Set(view.army.workshops.map((w) => w.buildingId));
  const openSlot = view.slots.find((slot) => slot.id === openSlotId);
  const close = () => setOpenSlotId(null);

  const unlockReason = !view.constructionAvailable
    ? strings.errors.ALREADY_BUILT_THIS_TURN
    : view.unlock.affordable
      ? undefined
      : strings.errors.INSUFFICIENT_RESOURCES;

  return (
    <div className="settlement-layout">
      <section className="slots-panel" aria-labelledby="slots-title">
        <h2 id="slots-title" className="panel__title">{t.slotsTitle}</h2>
        <ConstructionStatus view={view} />
        <VillageView view={view} onOpen={setOpenSlotId} />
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

      {openSlot?.state === 'locked' && (
        <UnlockWindow
          slotIndex={openSlot.index}
          cost={view.unlock.cost}
          affordable={view.unlock.affordable}
          reason={unlockReason}
          onClose={close}
          onUnlock={() => {
            if (run({ type: 'UnlockSlot', slotId: openSlot.id })) close();
          }}
        />
      )}

      {openSlot?.state === 'empty' && (
        <BuildWindow
          slotIndex={openSlot.index}
          options={view.buildOptions}
          onClose={close}
          onBuild={(definitionId) => {
            if (run({ type: 'StartConstruction', slotId: openSlot.id, definitionId })) close();
          }}
        />
      )}

      {openSlot?.building && (
        <BuildingWindow
          building={openSlot.building}
          workshop={workshopIds.has(openSlot.building.id)}
          onClose={close}
          onAssign={() => run({ type: 'AssignWorker', buildingId: openSlot.building?.id, count: 1 })}
          onUnassign={() => run({ type: 'UnassignWorker', buildingId: openSlot.building?.id, count: 1 })}
          onUpgrade={() => run({ type: 'UpgradeBuilding', buildingId: openSlot.building?.id })}
          onOpenWorkshop={() => {
            close();
            setWorkshopId(openSlot.building?.id ?? null);
          }}
          onDemolish={() => {
            close();
            setDemolishSlot(openSlot);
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
