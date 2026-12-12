import { describe, expect, it } from 'vitest';
import { endTurnClosingEvents } from './sessionHelpers';
import { garrisonOf } from '../../src/domain/army/garrison';
import { createGameSession } from '../../src/application/session/gameSession';
import { resolveEconomyPhase } from '../../src/application/turn/economyPhase';
import { endPlayerTurn } from '../../src/application/turn/endTurn';
import { orderEtas } from '../../src/domain/army/equipmentProduction';
import { gameStateSchema, replaceSettlement } from '../../src/domain/game/gameState';
import { checkSettlementInvariants } from '../../src/domain/settlement/invariants';
import { loadGameConfig } from '../../src/infrastructure/config/loadGameConfig';

const config = loadGameConfig();
const FORT = 'fort_ashford';

/** Сесія, у якій казарму збудовано командою; три ходи — запас ресурсів для тестів найму. */
function sessionWithBarracks() {
  const session = createGameSession(config);
  const run = (command: Record<string, unknown>) => {
    const result = session.execute({ settlementId: FORT, ...command });
    if (!result.ok) throw new Error(JSON.stringify(result.errors));
  };
  run({ type: 'StartConstruction', slotId: 'slot-5', definitionId: 'barracks' });
  for (let i = 0; i < 3; i++) endTurnClosingEvents(session);
  const settlement = () => session.getSnapshot().state.settlements[0]!;
  return { session, run, settlement, barracksId: 'bld-1' };
}

describe('військо й найм через сесію гри (MVP_ROADMAP.md Етап 5)', () => {
  it('списи → найм списоносців → гарнізон наступного ходу; утримання з наступного ходу', () => {
    const { session, run, settlement, barracksId } = sessionWithBarracks();
    expect(settlement().buildings.find((b) => b.id === barracksId)?.status).toBe('active');

    // 6 списів у казармі: 1 × ceil(6 / 2) = 3 ходи.
    run({ type: 'QueueEquipment', buildingId: barracksId, equipmentId: 'spear', quantity: 6 });
    expect(settlement().orderQueue[0]).toMatchObject({ kind: 'equipment', turnsWorked: 0 });
    expect(orderEtas(settlement(), config).get('order-2')).toBe(3);
    endTurnClosingEvents(session);
    endTurnClosingEvents(session);
    const ready = endTurnClosingEvents(session);
    expect(ready.ok && ready.value.settlements[FORT]?.completedEquipment.map((o) => o.equipmentId)).toEqual(['spear']);
    expect(settlement().equipment['spear']).toBe(6);

    const before = settlement();
    run({ type: 'QueueRecruitment', unitTypeId: 'spearman', count: 6 });
    expect(settlement().population.civilians).toBe(before.population.civilians - 6);
    expect(settlement().equipment['spear']).toBe(0);
    expect(settlement().resources.gold).toBe(before.resources.gold - 6 * 18);

    // Хід найму: утримання ще за 8 бійців героя, новобранці приходять наприкінці ходу.
    const arrival = endTurnClosingEvents(session);
    expect(arrival.ok).toBe(true);
    if (!arrival.ok) return;
    const report = arrival.value.settlements[FORT]!;
    expect(report.completedRecruitment).toEqual([
      { kind: 'recruitment', id: 'order-3', buildingId: barracksId, unitTypeId: 'spearman', count: 6, turnsWorked: 1 },
    ]);
    const upkeep = (r: typeof report) => r.economy.log.filter((e) => e.reason === 'armyUpkeep').reduce((sum, e) => sum + e.amount, 0);
    expect(upkeep(report)).toBe(-2); // ceil(8 / 4)

    const state = session.getSnapshot().state;
    const garrison = garrisonOf(state, settlement());
    expect(garrison?.unitStacks).toEqual([{ id: 'stack-4', unitTypeId: 'spearman', count: 6, morale: 70 }]);
    expect(gameStateSchema.safeParse(state).success).toBe(true);
    expect(checkSettlementInvariants(settlement(), config)).toEqual([]);

    // Далі утримання — за 14 бійців, рівно один раз за глобальний хід.
    const next = endTurnClosingEvents(session);
    expect(next.ok && upkeep(next.value.settlements[FORT]!)).toBe(-4); // ceil(14 / 4)
    expect(resolveEconomyPhase({ ...session.getSnapshot().state, lastEconomyTurn: session.getSnapshot().state.turn }, config).ok).toBe(false);
  });

  it('герой забирає новобранців із гарнізону й виходить із ними на карту', () => {
    const { session, run, settlement } = sessionWithBarracks();
    run({ type: 'QueueRecruitment', unitTypeId: 'militia', count: 5 });
    endTurnClosingEvents(session);
    const garrisonStack = garrisonOf(session.getSnapshot().state, settlement())!.unitStacks[0]!;

    run({ type: 'TransferStack', stackId: garrisonStack.id });
    const state = session.getSnapshot().state;
    expect(settlement().garrisonArmyId).toBeNull();
    // 8 + 5 ополченців — один загін із 13.
    expect(state.armies.find((a) => a.id === 'army-player')?.unitStacks.map((s) => s.count)).toEqual([13]);

    expect(session.execute({ type: 'MoveArmy', armyId: 'army-player', x: 7, y: 18 }).ok).toBe(true);
    const away = session.execute({ type: 'TransferStack', settlementId: FORT, stackId: 'army-player-stack-1' });
    expect(away.ok || away.errors[0]?.code).toBe('HERO_NOT_IN_SETTLEMENT');
  });

  it('штраф моралі за нестачу не зачіпає новобранців, що прибули цього ходу (I-25)', () => {
    const { session, run, settlement } = sessionWithBarracks();
    run({ type: 'QueueRecruitment', unitTypeId: 'militia', count: 5 });
    // Без золота й їжі, з великим військом героя: нестача — мораль армій падає на 5.
    const poor = replaceSettlement(session.getSnapshot().state, { ...settlement(), resources: { ...settlement().resources, gold: 0, food: 0 } });
    const big = Array.from({ length: 5 }, (_, i) => ({ id: `big-${i}`, unitTypeId: 'militia', count: 20, morale: 60 }));
    const broke = { ...poor, armies: poor.armies.map((a) => (a.id === 'army-player' ? { ...a, unitStacks: big } : a)) };
    const heroMorale = broke.armies.find((a) => a.id === 'army-player')!.unitStacks[0]!.morale;

    const result = endPlayerTurn(broke, config);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const economy = result.value.report.settlements[FORT]?.economy;
    expect(economy?.foodDeficit || economy?.goldDeficit).toBe(true);
    const state = result.value.state;
    expect(state.armies.find((a) => a.id === 'army-player')?.unitStacks[0]?.morale).toBe(heroMorale - 5);
    const fort = state.settlements[0]!;
    expect(garrisonOf(state, fort)?.unitStacks.map((st) => st.morale)).toEqual([config.army.recruitMorale]);
  });
});
