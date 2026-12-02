import { strings } from '../../config/content/strings.uk';
import type { SettlementView } from '../../application/queries/settlementView';
import type { TurnReport } from '../../application/turn/endTurn';
import { RESOURCE_TYPES, type ResourceType } from '../../domain/economy/resources';
import { buildingName, costText } from './format';

const t = strings.settlement;

export function QueuePanel({ view }: { view: SettlementView }) {
  return (
    <section className="panel" aria-labelledby="queue-title">
      <h2 id="queue-title" className="panel__title">
        {t.queueTitle} <span className="panel__counter">{view.queue.length}/{view.queueLimit}</span>
      </h2>
      {view.queue.length === 0 ? (
        <p className="note">{t.queueEmpty}</p>
      ) : (
        <ol className="queue">
          {view.queue.map((entry, index) => {
            const label =
              entry.kind === 'build'
                ? buildingName(entry.target)
                : entry.kind === 'unlockSlot'
                  ? `${t.queueUnlock} ${entry.target}`
                  : `${t.queueUpgrade} ${entry.target}`;
            return (
              <li key={`${entry.kind}-${entry.target}-${index}`} className={entry.inProgress ? 'queue__item queue__item--active' : 'queue__item'}>
                <span>{label}</span>
                <span className="queue__turns">⏳ {entry.turnsRemaining}</span>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}

export function UpgradePanel({ view, onUpgrade }: { view: SettlementView; onUpgrade: () => void }) {
  const upgrade = view.upgrade;
  return (
    <section className="panel" aria-labelledby="upgrade-title">
      <h2 id="upgrade-title" className="panel__title">{t.upgradeTitle}</h2>
      <p>
        {t.tier} {view.tier} — {t.tierNames[view.tier]}
      </p>
      {upgrade.maxTierReached || upgrade.targetTier === null ? (
        <p className="note">{t.upgradeMax}</p>
      ) : upgrade.queued ? (
        <p className="note">{t.upgradeQueued}</p>
      ) : (
        <>
          <p className="note">
            {t.upgradeRequirements}: {upgrade.activeBuildings}/{upgrade.minActiveBuildings}
            {upgrade.missingBuildingIds.length > 0 &&
              ` · ${t.upgradeMissing}: ${upgrade.missingBuildingIds.map(buildingName).join(', ')}`}
          </p>
          <button type="button" className="button button--primary" disabled={!upgrade.canStart} onClick={onUpgrade}>
            {t.upgradeTo} {upgrade.targetTier} · {costText(upgrade.cost)} · ⏳ {upgrade.time}
          </button>
        </>
      )}
    </section>
  );
}

export function MarketPanel({
  view,
  onTrade,
}: {
  view: SettlementView;
  onTrade: (resource: ResourceType, direction: 'buy' | 'sell', quantity: number) => void;
}) {
  const lot = 10;
  return (
    <section className="panel" aria-labelledby="market-title">
      <h2 id="market-title" className="panel__title">{t.marketTitle}</h2>
      {!view.market.active ? (
        <p className="note">{t.marketUnavailable}</p>
      ) : (
        <table className="market">
          <tbody>
            {view.market.offers.map((offer) => {
              const resource = strings.resources[offer.resource];
              const quantity = Math.min(lot, offer.remaining);
              return (
                <tr key={offer.resource}>
                  <th scope="row">
                    {resource.icon} {resource.name}
                  </th>
                  <td>
                    <button
                      type="button"
                      className="button button--small"
                      disabled={quantity === 0}
                      onClick={() => onTrade(offer.resource, 'buy', quantity)}
                    >
                      {t.buy} {quantity} · 🪙 {quantity * offer.buy}
                    </button>
                  </td>
                  <td>
                    <button
                      type="button"
                      className="button button--small"
                      disabled={quantity === 0}
                      onClick={() => onTrade(offer.resource, 'sell', quantity)}
                    >
                      {t.sell} {quantity} · 🪙 {quantity * offer.sell}
                    </button>
                  </td>
                  <td className="market__remaining" title={t.marketLimit}>
                    {offer.remaining}/{view.market.limit}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </section>
  );
}

export type CompletedTask = NonNullable<TurnReport['settlements'][string]>['completedConstruction'][number];

export function TurnReportPanel({
  report,
  settlementId,
  describeTask,
}: {
  report: TurnReport | null;
  settlementId: string;
  describeTask: (task: CompletedTask) => string;
}) {
  const settlementReport = report?.settlements[settlementId];
  return (
    <section className="panel" aria-labelledby="report-title" data-panel="turn-report">
      <h2 id="report-title" className="panel__title">
        {t.reportTitle}
        {report && ` · ${strings.gameScreen.turn} ${report.turn}`}
      </h2>
      {!settlementReport ? (
        <p className="note">{t.reportEmpty}</p>
      ) : (
        <ReportBody report={settlementReport} describeTask={describeTask} />
      )}
    </section>
  );
}

function ReportBody({
  report,
  describeTask,
}: {
  report: NonNullable<TurnReport['settlements'][string]>;
  describeTask: (task: CompletedTask) => string;
}) {
  // Сумарна зміна кожного ресурсу за хід — сума записів журналу (вона дорівнює зміні запасу).
  const totals = Object.fromEntries(RESOURCE_TYPES.map((r) => [r, 0])) as Record<ResourceType, number>;
  for (const entry of report.economy.log) totals[entry.resource] += entry.amount;

  return (
    <ul className="report">
      <li className="report__deltas">
        {RESOURCE_TYPES.map((resource) => {
          const delta = totals[resource];
          return (
            <span key={resource} className={delta < 0 ? 'delta delta--negative' : delta > 0 ? 'delta delta--positive' : 'delta'}>
              {strings.resources[resource].icon} {delta > 0 ? `+${delta}` : delta}
            </span>
          );
        })}
      </li>
      {report.completedConstruction.length > 0 && (
        <li>
          ✅ {t.reportCompleted}: {report.completedConstruction.map(describeTask).join(', ')}
        </li>
      )}
      {report.completedEquipment.length > 0 && (
        <li>
          🛠️ {strings.army.reportEquipment}:{' '}
          {report.completedEquipment
            .map((order) => `${strings.equipment[order.equipmentId]?.name ?? order.equipmentId} × ${order.quantity}`)
            .join(', ')}
        </li>
      )}
      {report.completedRecruitment.length > 0 && (
        <li>
          🪖 {strings.army.reportRecruits}:{' '}
          {report.completedRecruitment.map((order) => `${strings.units[order.unitTypeId] ?? order.unitTypeId} ${order.count}`).join(', ')}
        </li>
      )}
      {report.economy.populationGrowth > 0 && (
        <li>
          👥 {t.reportGrowth}: +{report.economy.populationGrowth}
        </li>
      )}
      {Object.keys(report.economy.overflow).length > 0 && (
        <li className="report__warning">
          📦 {t.reportOverflow}: {costText(report.economy.overflow)}
        </li>
      )}
      {report.economy.foodDeficit && <li className="report__warning">⚠️ {t.reportFoodDeficit}</li>}
      {report.economy.goldDeficit && <li className="report__warning">⚠️ {t.reportGoldDeficit}</li>}
    </ul>
  );
}
