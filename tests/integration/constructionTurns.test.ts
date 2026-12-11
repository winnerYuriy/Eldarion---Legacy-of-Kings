import { describe, expect, it } from 'vitest';
import { endTurnClosingEvents, withoutCampaignPressure } from './sessionHelpers';
import { createGameSession } from '../../src/application/session/gameSession';
import { gameStateSchema } from '../../src/domain/game/gameState';
import { checkSettlementInvariants } from '../../src/domain/settlement/invariants';
import { loadGameConfig } from '../../src/infrastructure/config/loadGameConfig';

// Без набігу й ліміту ходів: тут перевіряється лише будівництво (Етап 3).
const config = withoutCampaignPressure(loadGameConfig());
const FORT = 'fort_ashford';

describe('будівництво через сесію гри (MVP_ROADMAP.md Етап 3)', () => {
  it('казарма: команда → 3 ходи → активна; ресурси списані один раз', () => {
    const session = createGameSession(config);
    const result = session.execute({ type: 'StartConstruction', settlementId: FORT, slotId: 'slot-5', definitionId: 'barracks' });
    expect(result.ok).toBe(true);

    const settlement = () => session.getSnapshot().state.settlements[0]!;
    expect(settlement().resources.gold).toBe(360);
    const barracksId = settlement().slots[4]!.buildingId!;
    expect(barracksId).toBe('bld-1');

    for (let i = 0; i < 2; i++) expect(endTurnClosingEvents(session).ok).toBe(true);
    expect(settlement().buildings.find((b) => b.id === barracksId)?.status).toBe('constructing');

    const report = endTurnClosingEvents(session);
    expect(report.ok && report.value.settlements[FORT]?.completedConstruction).toEqual([
      { kind: 'build', buildingId: 'bld-1', turnsRemaining: 0 },
    ]);
    expect(settlement().buildings.find((b) => b.id === barracksId)?.status).toBe('active');
    expect(session.getSnapshot().state.turn).toBe(4);
    expect(checkSettlementInvariants(settlement(), config)).toEqual([]);
  });

  it('повний шлях до рівня II: казарма → підвищення → кузня й ринок', () => {
    const session = createGameSession(config);
    const run = (command: Record<string, unknown>) => {
      const result = session.execute({ settlementId: FORT, ...command });
      if (!result.ok) throw new Error(JSON.stringify(result.errors));
    };
    const settlement = () => session.getSnapshot().state.settlements[0]!;
    /** Завершує ходи, доки вистачить ресурсів (без дій гравця, не довше 30 ходів). */
    const waitFor = (cost: Partial<Record<'gold' | 'wood' | 'stone' | 'iron', number>>) => {
      for (let turns = 0; turns < 30; turns++) {
        const stock = settlement().resources;
        if (Object.entries(cost).every(([k, v]) => stock[k as keyof typeof stock] >= (v ?? 0))) return;
        endTurnClosingEvents(session);
      }
      throw new Error(`ресурсів не вистачило за 30 ходів: ${JSON.stringify(cost)}`);
    };

    run({ type: 'StartConstruction', slotId: 'slot-5', definitionId: 'barracks' });
    for (let i = 0; i < 3; i++) endTurnClosingEvents(session);

    // Підвищення: 250 золота, 100 деревини (рівно місткість складу), 80 каменю, 20 заліза.
    waitFor({ gold: 250, wood: 100, stone: 80, iron: 20 });
    run({ type: 'UpgradeSettlement' });
    for (let i = 0; i < 4; i++) endTurnClosingEvents(session);
    expect(settlement().tier).toBe(2);
    expect(settlement().slots.filter((s) => s.unlocked)).toHaveLength(7);

    waitFor({ gold: 160, wood: 50, stone: 10 });
    run({ type: 'StartConstruction', slotId: 'slot-6', definitionId: 'market' });
    for (let i = 0; i < 2; i++) endTurnClosingEvents(session);
    // Ліміт 50 рахується сумарно для продажу й купівлі. Золото до цього ходу майже
    // впирається в місткість 1000, тож продаємо небагато.
    run({ type: 'TradeResource', resource: 'food', direction: 'sell', quantity: 25 });
    run({ type: 'TradeResource', resource: 'food', direction: 'buy', quantity: 25 });
    const second = session.execute({ settlementId: FORT, type: 'TradeResource', resource: 'food', direction: 'sell', quantity: 1 });
    expect(!second.ok && second.errors[0].code).toBe('MARKET_LIMIT_EXCEEDED');

    // Ліміт ринку скидається з новим ходом.
    endTurnClosingEvents(session);
    expect(settlement().marketTradedThisTurn).toEqual({});
    expect(checkSettlementInvariants(settlement(), config)).toEqual([]);
    expect(gameStateSchema.safeParse(JSON.parse(JSON.stringify(session.getSnapshot().state))).success).toBe(true);
  });

  it('демонтаж через команду повертає ресурси й звільняє слот', () => {
    const session = createGameSession(config);
    const result = session.execute({ type: 'DemolishBuilding', settlementId: FORT, buildingId: 'building-4' });
    expect(result.ok).toBe(true);
    expect(session.getSnapshot().state.settlements[0]!.slots[3]!.buildingId).toBeNull();
  });

  it('невдала команда не змінює знімок і не сповіщає підписників', () => {
    const session = createGameSession(config);
    let notified = 0;
    session.subscribe(() => notified++);
    const before = session.getSnapshot();
    const result = session.execute({ type: 'StartConstruction', settlementId: FORT, slotId: 'slot-6', definitionId: 'barracks' });
    expect(!result.ok && result.errors[0].code).toBe('SLOT_LOCKED');
    expect(session.getSnapshot()).toBe(before);
    expect(notified).toBe(0);
  });
});
