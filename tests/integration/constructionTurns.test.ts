import { describe, expect, it } from 'vitest';
import { endTurnClosingEvents, withoutCampaignPressure } from './sessionHelpers';
import { getSettlementView } from '../../src/application/queries/settlementView';
import { createGameSession } from '../../src/application/session/gameSession';
import { createInitialGameState, gameStateSchema } from '../../src/domain/game/gameState';
import { checkSettlementInvariants } from '../../src/domain/settlement/invariants';
import { loadGameConfig } from '../../src/infrastructure/config/loadGameConfig';

// Без набігу й ліміту ходів: тут перевіряється лише будівництво (Етап 3).
const config = withoutCampaignPressure(loadGameConfig());
const FORT = 'fort_ashford';

describe('будівництво через сесію гри (MVP_ROADMAP.md Етап 3)', () => {
  it('казарма активна одразу; найм того ж ходу; друга дія — ні; наступного ходу — знову можна', () => {
    const session = createGameSession(config);
    const result = session.execute({ type: 'StartConstruction', settlementId: FORT, slotId: 'slot-5', definitionId: 'barracks' });
    expect(result.ok).toBe(true);

    const settlement = () => session.getSnapshot().state.settlements[0]!;
    const view = () => getSettlementView(session.getSnapshot().state, FORT, config)!;
    expect(settlement().resources.gold).toBe(360);
    expect(settlement().buildings.find((b) => b.id === 'bld-1')?.status).toBe('active');
    expect(view().slots[4]?.building?.definitionId).toBe('barracks');
    expect(view().constructionAvailable).toBe(false);
    expect(view().army.recruitOptions.find((o) => o.unitTypeId === 'militia')?.available).toBe(true);

    const second = session.execute({ type: 'UnlockSlot', settlementId: FORT, slotId: 'slot-6' });
    expect(!second.ok && second.errors[0].code).toBe('ALREADY_BUILT_THIS_TURN');

    expect(endTurnClosingEvents(session).ok).toBe(true);
    expect(view().constructionAvailable).toBe(true);
    expect(checkSettlementInvariants(settlement(), config)).toEqual([]);
  });

  it('ферма, збудована цього ходу, з працівниками дає їжу вже в цьому ході', () => {
    const session = createGameSession(config);
    const run = (command: Record<string, unknown>) => expect(session.execute({ settlementId: FORT, ...command }).ok).toBe(true);
    run({ type: 'StartConstruction', slotId: 'slot-5', definitionId: 'farm' });
    run({ type: 'AssignWorker', buildingId: 'bld-1', count: 2 });
    const report = endTurnClosingEvents(session);
    // Стартова ферма: 10 працівників × 2 = 20; нова: 2 × 2 = 4.
    expect(report.ok && report.value.settlements[FORT]?.economy.food.produced).toBe(24);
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
    endTurnClosingEvents(session);

    // Підвищення: 250 золота, 100 деревини (рівно місткість складу), 80 каменю, 20 заліза — одразу.
    waitFor({ gold: 250, wood: 100, stone: 80, iron: 20 });
    run({ type: 'UpgradeSettlement' });
    expect(settlement().tier).toBe(2);
    expect(settlement().slots.filter((s) => s.unlocked)).toHaveLength(7);
    endTurnClosingEvents(session);

    waitFor({ gold: 160, wood: 50, stone: 10 });
    run({ type: 'StartConstruction', slotId: 'slot-6', definitionId: 'market' });
    expect(getSettlementView(session.getSnapshot().state, FORT, config)!.market.active).toBe(true);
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

describe('рівні будівель через сесію (I-28, специфікація §7.2)', () => {
  const richTier2 = () => {
    const start = createInitialGameState(config);
    const fort = { ...start.settlements[0]!, tier: 2 as const, resources: { gold: 900, wood: 200, stone: 200, iron: 50, food: 200 } };
    return { ...start, settlements: [fort] };
  };

  it('покращення ферми на фортеці II: рівень II, 15 робочих місць; хід використано', () => {
    const session = createGameSession(config, richTier2());
    expect(session.execute({ type: 'UpgradeBuilding', settlementId: FORT, buildingId: 'building-2' }).ok).toBe(true);
    const farm = getSettlementView(session.getSnapshot().state, FORT, config)!.slots[1]!.building!;
    expect(farm).toMatchObject({ level: 2, maxWorkers: 15 });
    expect(farm.upgrade).toMatchObject({ targetLevel: 3, available: false });
    expect(farm.upgrade!.blockedBy).toContain('ALREADY_BUILT_THIS_TURN');
  });

  it('до покращення запит показує ціну й ефект: робочих місць 10 → 15', () => {
    const farm = getSettlementView(richTier2(), FORT, config)!.slots[1]!.building!;
    expect(farm.upgrade).toMatchObject({ targetLevel: 2, available: true, cost: { gold: 120, wood: 45, stone: 20 } });
    expect(farm.upgrade!.effects).toEqual([{ kind: 'workers', from: 10, to: 15 }]);
  });

  it('на фортеці I покращення ферми недоступне (TIER_TOO_LOW); ратуша не покращується', () => {
    const view = getSettlementView(createGameSession(config).getSnapshot().state, FORT, config)!;
    expect(view.slots[1]!.building!.upgrade).toMatchObject({ targetLevel: 2, available: false });
    expect(view.slots[1]!.building!.upgrade!.blockedBy).toContain('TIER_TOO_LOW');
    expect(view.slots[0]!.building!.upgrade).toBeNull();
    expect(view.slots[1]!.building!.level).toBe(1);
  });

  it('старе збереження без рівнів будівель завантажується: усі будівлі рівня I', () => {
    const raw = JSON.parse(JSON.stringify(createInitialGameState(config))) as { settlements: { buildings: Record<string, unknown>[] }[] };
    for (const building of raw.settlements[0]!.buildings) delete building.level;
    const parsed = gameStateSchema.parse(raw);
    expect(parsed.settlements[0]!.buildings.every((b) => b.level === 1)).toBe(true);
  });
});

describe('рівні будівель — після фінальної перевірки (I-28)', () => {
  it('ратуша показує рівень фортеці', () => {
    const start = createInitialGameState(config);
    const state = { ...start, settlements: [{ ...start.settlements[0]!, tier: 2 as const }] };
    expect(getSettlementView(state, FORT, config)!.slots[0]!.building!.level).toBe(2);
  });

  it('казарма: II — покращені воїни й перенавчання загонів, III — замовлення до 40', () => {
    const session = createGameSession(config);
    session.execute({ type: 'StartConstruction', settlementId: FORT, slotId: 'slot-5', definitionId: 'barracks' });
    const state = session.getSnapshot().state;
    const viewAt = (level: number) =>
      getSettlementView(
        {
          ...state,
          settlements: state.settlements.map((s) => ({
            ...s,
            tier: level as 1 | 2 | 3,
            builtThisTurn: false,
            resources: { gold: 1000, wood: 500, stone: 500, iron: 100, food: 200 },
            buildings: s.buildings.map((b) => (b.definitionId === 'barracks' ? { ...b, level } : b)),
          })),
        },
        FORT,
        config,
      )!;
    const upgradeOf = (level: number) => viewAt(level).slots[4]!.building!.upgrade;

    expect(upgradeOf(1)).toMatchObject({ targetLevel: 2, effects: [{ kind: 'elite' }] });
    expect(viewAt(1).army).toMatchObject({ upgradesStacks: false, stackUpgrades: [] });
    expect(viewAt(1).army.recruitOptions.map((o) => o.unitTypeId)).toContain('militia');

    expect(upgradeOf(2)).toMatchObject({ targetLevel: 3, effects: [{ kind: 'recruits', from: 20, to: 40 }] });
    const army = viewAt(2).army;
    expect(army.recruitOptions).toHaveLength(6);
    expect(army.recruitOptions.every((o) => o.unitTypeId.endsWith('_2'))).toBe(true);
    // Вісім ополченців героя: (12 − 8) × 8 золота.
    expect(army.stackUpgrades).toEqual([
      {
        stackId: 'army-player-stack-1', army: 'hero', unitTypeId: 'militia', targetUnitTypeId: 'militia_2', count: 8,
        from: { hp: 10, attack: 3, armor: 1, range: 1 }, to: { hp: 13, attack: 4, armor: 2, range: 1 },
        cost: { gold: 32 }, available: true, blockedBy: [], missingBuildings: [],
      },
    ]);
    expect(upgradeOf(3)).toBeNull();
  });
});
