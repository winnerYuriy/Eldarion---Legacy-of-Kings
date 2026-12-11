import { useEffect, useMemo, useRef, useState } from 'react';
import { strings } from '../../config/content/strings.uk';
import { getBattleView } from '../../application/queries/battleView';
import { getCampaignView } from '../../application/queries/campaignView';
import { getSettlementView } from '../../application/queries/settlementView';
import { createHeroRoutePlanner, getWorldView } from '../../application/queries/worldView';
import type { GameSession } from '../../application/session/gameSession';
import type { GridPosition } from '../../domain/shared/schema';
import { IMAGES } from '../assets';
import { BattlePanel } from '../battle/BattlePanel';
import {
  CampaignEndWindow,
  CampaignEventWindow,
  EventResponseWindow,
  ObjectivesPanel,
  type Line,
} from '../campaign/CampaignWindows';
import { MapPanel } from '../map/MapPanel';
import { buildingName, errorMessage } from '../settlement/format';
import { SettlementPanel } from '../settlement/SettlementPanel';
import type { CompletedTask } from '../settlement/SidePanels';
import { useGameSnapshot } from '../state/gameSessionStore';
import { useUiStore } from '../state/uiStore';
import { ResourceIcon } from '../ui/ResourceIcon';

const TOAST_MS = 3500;
type CampaignTab = 'map' | 'settlement';

/**
 * Екран кампанії: спільна шапка (ресурси, хід, «Завершити хід») і вкладки
 * «Карта» (Етап 4) та «Поселення» (Етап 3). Тимчасовий вигляд — фінальний на Етапі 9.
 */
export function CampaignScreen({ session }: { session: GameSession }) {
  const returnToMenu = useUiStore((state) => state.returnToMenu);
  const showWindow = useUiStore((state) => state.showWindow);
  const { state, lastReport, autosaveFailed } = useGameSnapshot(session);
  const settlementId = state.settlements[0]?.id ?? '';
  const settlementView = getSettlementView(state, settlementId, session.config);
  const worldView = getWorldView(state, session.config);
  const battleView = getBattleView(state, session.config);
  const campaignView = getCampaignView(state, session.config);
  const campaignOver = campaignView.result !== 'inProgress';
  // Найдешевші шляхи героя рахуються раз на знімок стану.
  const planRoute = useMemo(() => createHeroRoutePlanner(state, session.config), [state, session.config]);
  const [routeTarget, setRouteTarget] = useState<GridPosition | null>(null);
  const [walking, setWalking] = useState(false);

  const [tab, setTab] = useState<CampaignTab>('map');
  const [eventResponse, setEventResponse] = useState<{ title: string; lines: readonly Line[] } | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(toastTimer.current), []);

  if (!settlementView) return null;
  const t = strings.settlement;

  const showToast = (message: string) => {
    setToast(message);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), TOAST_MS);
  };

  const runBattle = (command: Record<string, unknown>): boolean => {
    const result = session.execute(command);
    if (!result.ok) showToast(errorMessage(result.errors));
    return result.ok;
  };

  const runSettlement = (command: Record<string, unknown>): boolean => {
    const result = session.execute({ ...command, settlementId });
    if (!result.ok) showToast(errorMessage(result.errors));
    return result.ok;
  };

  const moveHero = (target: GridPosition): boolean => {
    // Свіжий знімок: команда може йти після анімації, коли рендер ще не оновився.
    const hero = getWorldView(session.getSnapshot().state, session.config).hero;
    if (!hero) return false;
    if (hero.position.x === target.x && hero.position.y === target.y) return true;
    const view = getWorldView(session.getSnapshot().state, session.config);
    const enemy = view.armies.some((a) => a.owner === 'enemy' && a.position.x === target.x && a.position.y === target.y);
    // На ворожу армію не ходять — її атакують (Етап 6).
    const type = enemy ? 'StartBattle' : 'MoveArmy';
    const result = session.execute({ type, armyId: hero.armyId, x: target.x, y: target.y });
    if (!result.ok) showToast(errorMessage(result.errors));
    return result.ok;
  };

  const endTurn = () => {
    const result = session.endTurn();
    if (!result.ok) showToast(errorMessage(result.errors));
  };

  const resolveEvent = (eventId: string, choiceId: string | null): boolean => {
    const result = session.execute({ type: 'ResolveEvent', eventId, choiceId });
    if (!result.ok) showToast(errorMessage(result.errors));
    return result.ok;
  };

  const newCampaign = () => {
    returnToMenu();
    showWindow('newGame');
  };

  const describeTask = (task: CompletedTask): string => {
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
            {worldView.hero?.name} · {settlementView.name} · {t.tier} {settlementView.tier} ·{' '}
            <span data-turn={settlementView.turn}>
              {strings.gameScreen.turn} {settlementView.turn}
            </span>
            {autosaveFailed && (
              <span className="autosave--failed" role="status" data-autosave="failed">
                {' · ⚠ '}
                {strings.campaign.autosaveFailed}
              </span>
            )}
          </p>
        </div>

        <div className="view-tabs" role="tablist" aria-label={strings.campaign.viewsLabel}>
          {(['map', 'settlement'] as const).map((id) => (
            <button
              key={id}
              type="button"
              role="tab"
              className="view-tabs__tab"
              aria-selected={tab === id && !battleView}
              disabled={battleView !== null}
              onClick={() => setTab(id)}
            >
              {id === 'map' ? `🗺️ ${strings.campaign.mapTab}` : `🏰 ${strings.campaign.settlementTab}`}
            </button>
          ))}
        </div>

        <ul className="resource-bar" aria-label="Ресурси">
          {settlementView.resources.map((resource) => {
            const info = strings.resources[resource.type];
            const full = resource.amount >= resource.capacity;
            return (
              <li
                key={resource.type}
                className={full ? 'resource resource--full' : 'resource'}
                title={`${info.name}: ${resource.amount} / ${resource.capacity}`}
                data-resource={resource.type}
              >
                <ResourceIcon kind={resource.type} />
                <span className="resource__amount">{resource.amount}</span>
                <span className="resource__capacity">/{resource.capacity}</span>
                <span className="visually-hidden">{info.name}</span>
              </li>
            );
          })}
          <li className="resource" title={t.population} data-resource="population">
            <ResourceIcon kind="population" />
            <span className="resource__amount">{settlementView.population.civilians}</span>
            <span className="resource__capacity">/{settlementView.population.housing}</span>
            <span className="resource__free">
              ({settlementView.population.unemployed} {t.freeWorkers})
            </span>
          </li>
        </ul>

        <div className="settlement-bar__actions">
          <button type="button" className="button" onClick={returnToMenu}>
            {strings.gameScreen.toMenu}
          </button>
          <button type="button" className="button button--primary" onClick={endTurn} disabled={walking || battleView !== null || campaignOver}>
            {t.endTurn}
          </button>
        </div>
      </header>

      {battleView ? (
        <BattlePanel view={battleView} run={runBattle} />
      ) : tab === 'map' ? (
        <MapPanel
          view={worldView}
          settlementId={settlementId}
          lastReport={lastReport}
          describeTask={describeTask}
          planRoute={planRoute}
          routeTarget={routeTarget}
          onRouteTargetChange={setRouteTarget}
          walking={walking}
          onWalkingChange={setWalking}
          onMove={moveHero}
          onNotice={showToast}
          onEnterSettlement={() => setTab('settlement')}
          objectives={<ObjectivesPanel view={campaignView} />}
        />
      ) : (
        <SettlementPanel view={settlementView} lastReport={lastReport} describeTask={describeTask} run={runSettlement} />
      )}

      {/* Події й фінал — після битви: спершу гравець бачить її результат. */}
      {eventResponse ? (
        <EventResponseWindow
          title={eventResponse.title}
          lines={eventResponse.lines}
          heroName={campaignView.summary.heroName}
          onClose={() => setEventResponse(null)}
        />
      ) : (
        !battleView &&
        campaignView.event && (
          <CampaignEventWindow
            key={campaignView.event.id}
            event={campaignView.event}
            heroName={campaignView.summary.heroName}
            resolve={resolveEvent}
            onResponse={(title, lines) => setEventResponse({ title, lines })}
          />
        )
      )}
      {!battleView && !campaignView.event && !eventResponse && campaignOver && (
        <CampaignEndWindow view={campaignView} onNewCampaign={newCampaign} onMenu={returnToMenu} />
      )}

      {toast && (
        <div className="toast" role="alert">
          {toast}
        </div>
      )}
    </main>
  );
}
