import { useEffect, useRef, useState } from 'react';
import { strings } from '../../config/content/strings.uk';
import type { GameSession } from '../../application/session/gameSession';
import { getSettlementView, type SlotView } from '../../application/queries/settlementView';
import type { TurnReport } from '../../application/turn/endTurn';
import type { ResourceType } from '../../domain/economy/resources';
import { IMAGES } from '../assets';
import { BuildWindow } from '../settlement/BuildWindow';
import { DemolishWindow } from '../settlement/DemolishWindow';
import { buildingName, costText, errorMessage } from '../settlement/format';
import { MarketPanel, QueuePanel, TurnReportPanel, UpgradePanel } from '../settlement/SidePanels';
import { SlotCard } from '../settlement/SlotCard';
import { useGameSnapshot } from '../state/gameSessionStore';
import { useUiStore } from '../state/uiStore';

const t = strings.settlement;
const TOAST_MS = 3500;

/**
 * Тимчасовий екран поселення (MVP_ROADMAP.md Етап 3): слоти, будівництво, працівники,
 * рівень фортеці, ринок і завершення ходу. Фінальний вигляд — Етап 9.
 */
export function SettlementScreen({ session }: { session: GameSession }) {
  const returnToMenu = useUiStore((state) => state.returnToMenu);
  const { state, lastReport } = useGameSnapshot(session);
  const settlementId = state.settlements[0]?.id ?? '';
  const view = getSettlementView(state, settlementId, session.config);

  const [buildSlot, setBuildSlot] = useState<SlotView | null>(null);
  const [demolishSlot, setDemolishSlot] = useState<SlotView | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(toastTimer.current), []);

  if (!view) return null;

  const showToast = (message: string) => {
    setToast(message);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), TOAST_MS);
  };

  const run = (command: Record<string, unknown>): boolean => {
    const result = session.execute({ ...command, settlementId });
    if (!result.ok) showToast(errorMessage(result.errors));
    return result.ok;
  };

  const endTurn = () => {
    const result = session.endTurn();
    if (!result.ok) showToast(errorMessage(result.errors));
  };

  const describeTask = (task: TurnReport['settlements'][string]['completedConstruction'][number]): string => {
    switch (task.kind) {
      case 'build': {
        const definitionId = state.settlements[0]?.buildings.find((b) => b.id === task.buildingId)?.definitionId;
        return definitionId ? buildingName(definitionId) : t.buildTitle;
      }
      case 'unlockSlot':
        return t.queueUnlock;
      case 'upgradeTier':
        return `${t.queueUpgrade} ${task.targetTier}`;
    }
  };

  return (
    <main className="settlement-screen" style={{ backgroundImage: `url(${IMAGES.loadingScreen})` }}>
      <header className="settlement-bar">
        <div className="settlement-bar__title">
          <h1>{strings.gameScreen.campaign}</h1>
          <p>
            {view.name} · {t.tier} {view.tier} · <span data-turn={view.turn}>{strings.gameScreen.turn} {view.turn}</span>
          </p>
        </div>

        <ul className="resource-bar" aria-label="Ресурси">
          {view.resources.map((resource) => {
            const info = strings.resources[resource.type];
            const full = resource.amount >= resource.capacity;
            return (
              <li
                key={resource.type}
                className={full ? 'resource resource--full' : 'resource'}
                title={`${info.name}: ${resource.amount} / ${resource.capacity}`}
                data-resource={resource.type}
              >
                <span aria-hidden="true">{info.icon}</span>
                <span className="resource__amount">{resource.amount}</span>
                <span className="resource__capacity">/{resource.capacity}</span>
                <span className="visually-hidden">{info.name}</span>
              </li>
            );
          })}
          <li className="resource" title={t.population} data-resource="population">
            <span aria-hidden="true">👥</span>
            <span className="resource__amount">{view.population.civilians}</span>
            <span className="resource__capacity">/{view.population.housing}</span>
            <span className="resource__free">
              ({view.population.unemployed} {t.freeWorkers})
            </span>
          </li>
        </ul>

        <div className="settlement-bar__actions">
          <button type="button" className="button" onClick={returnToMenu}>
            {strings.gameScreen.toMenu}
          </button>
          <button type="button" className="button button--primary" onClick={endTurn}>
            {t.endTurn}
          </button>
        </div>
      </header>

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
          <TurnReportPanel report={lastReport} settlementId={settlementId} describeTask={describeTask} />
          <QueuePanel view={view} />
          <UpgradePanel view={view} onUpgrade={() => run({ type: 'UpgradeSettlement' })} />
          <MarketPanel
            view={view}
            onTrade={(resource: ResourceType, direction, quantity) => run({ type: 'TradeResource', resource, direction, quantity })}
          />
        </aside>
      </div>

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

      {toast && (
        <div className="toast" role="alert">
          {toast}
        </div>
      )}
    </main>
  );
}
