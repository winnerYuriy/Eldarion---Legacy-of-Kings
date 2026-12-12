import { describe, expect, it } from 'vitest';
import { getBattleView } from '../../src/application/queries/battleView';
import { getCampaignView } from '../../src/application/queries/campaignView';
import { getWorldView } from '../../src/application/queries/worldView';
import { createGameSession, type GameSession } from '../../src/application/session/gameSession';
import { gameConfigInput } from '../../src/config/balance';
import { applyBattleResult } from '../../src/domain/battle/battleResolution';
import { battleUnit } from '../../src/domain/battle/battleUnit';
import { startBattle } from '../../src/domain/battle/battleSetup';
import { DIFFICULTIES, type Difficulty } from '../../src/domain/campaign/difficulty';
import { validateGameConfig } from '../../src/domain/config/gameConfig';
import { createInitialGameState, gameStateSchema, type GameState } from '../../src/domain/game/gameState';
import { loadGameConfig } from '../../src/infrastructure/config/loadGameConfig';
import { endTurnClosingEvents } from './sessionHelpers';

const config = loadGameConfig();
const EVENT = 'ev_bandits_hardened';
const FLAG = 'hardened:bandits';

const state = (session: GameSession) => session.getSnapshot().state;
const at = (turn: number, difficulty: Difficulty): GameState => ({ ...createInitialGameState(config, { difficulty }), turn });

/** Стан, у якому розбійники вже загартовані, а герой стоїть поруч із шахтою. */
function nextToMine(difficulty: Difficulty, hardened = true): GameState {
  const base = createInitialGameState(config, { difficulty });
  const mine = base.world.objects.find((o) => o.id === 'iron_mine')!.position;
  return {
    ...base,
    explored: '1'.repeat(base.explored.length),
    campaign: { ...base.campaign, flags: hardened ? { [FLAG]: true } : {} },
    armies: base.armies.map((a) => (a.id === 'army-player' ? { ...a, position: { x: mine.x - 1, y: mine.y }, movementRemaining: 10 } : a)),
  };
}

function mineBattle(s: GameState) {
  const mine = s.world.objects.find((o) => o.id === 'iron_mine')!.position;
  const battle = startBattle(s, 'army-player', mine, 'battle-1', config);
  if (!battle.ok) throw new Error(JSON.stringify(battle.errors));
  return battle.value;
}

describe('складність (специфікація росту поселення §7.5)', () => {
  it('числа — як у таблиці', () => {
    expect(config.difficulty).toEqual({
      easy: { banditUpgrade: { turn: 20, hpPercent: 10, attack: 0, armor: 0 } },
      normal: { banditUpgrade: { turn: 15, hpPercent: 10, attack: 1, armor: 0 } },
      hard: { banditUpgrade: { turn: 10, hpPercent: 20, attack: 1, armor: 1 } },
    });
  });

  it('нова гра — Звичайна, якщо не обрано іншу; старе збереження теж', () => {
    expect(createInitialGameState(config).difficulty).toBe('normal');
    expect(createInitialGameState(config, { difficulty: 'hard' }).difficulty).toBe('hard');
    const old: Record<string, unknown> = { ...createInitialGameState(config) };
    delete old['difficulty'];
    expect(gameStateSchema.parse(old).difficulty).toBe('normal');
  });

  it.each(DIFFICULTIES)('%s: розбійники гартуються на своєму ході й лише раз', (difficulty) => {
    const { turn } = config.difficulty[difficulty].banditUpgrade;
    const session = createGameSession(config, at(turn - 2, difficulty));
    expect(endTurnClosingEvents(session).ok).toBe(true);
    expect(state(session).campaign.flags[FLAG]).toBeUndefined();
    expect(endTurnClosingEvents(session).ok).toBe(true);
    expect(state(session).turn).toBe(turn);
    expect(state(session).campaign.flags[FLAG]).toBe(true);
    expect(state(session).campaign.pendingEventIds).toContain(EVENT);
    expect(endTurnClosingEvents(session).ok).toBe(true);
    expect(state(session).campaign.pendingEventIds).not.toContain(EVENT);
    expect(state(session).campaign.firedEventIds.filter((id) => id === EVENT)).toHaveLength(1);
  });

  it('збереження, де хід посилення вже минув, його не наздоганяє', () => {
    const session = createGameSession(config, at(18, 'normal'));
    endTurnClosingEvents(session);
    expect(state(session).campaign.flags[FLAG]).toBeUndefined();
  });

  it('набіг, що з’явився після посилення, теж загартований', () => {
    const session = createGameSession(config, at(9, 'hard'));
    for (let i = 0; i < 3; i++) endTurnClosingEvents(session);
    expect(state(session).turn).toBe(12);
    const seen = { ...state(session), explored: '1'.repeat(state(session).explored.length) };
    const raid = getWorldView(seen, config).armies.find((a) => a.id === 'army-raid');
    expect(raid?.hardening).toEqual({ turn: 10, hpPercent: 20, attack: 1, armor: 1 });
  });

  it.each([
    // Охорона шахти: ополченці 10 HP / 3 / 1 і лучники 10 HP.
    ['easy', 11, 0, 0],
    ['normal', 11, 1, 0],
    ['hard', 12, 1, 1],
  ] as const)('%s: у битві — нові характеристики, чисельність та сама', (difficulty, hp, attack, armor) => {
    const battle = mineBattle(nextToMine(difficulty));
    const base = config.units.find((u) => u.id === 'militia')!;
    const guard = battle.stacks.find((s) => s.side === 'defender' && s.unitTypeId === 'militia')!;
    expect(battleUnit(config, guard)).toEqual({ ...base, hp, attack: base.attack + attack, armor: base.armor + armor });
    expect(guard.currentHp).toBe(8 * hp);
    const view = getBattleView({ ...nextToMine(difficulty), activeBattle: battle }, config)!;
    const shown = view.stacks.find((s) => s.id === guard.id)!;
    expect([shown.count, shown.hp, shown.maxHp, shown.hardened]).toEqual([8, 8 * hp, 8 * hp, true]);
    expect(view.hardening).toEqual(config.difficulty[difficulty].banditUpgrade);
    // Військо гравця — без змін.
    expect(battle.stacks.filter((s) => s.side === 'attacker').every((s) => s.bonus === null)).toBe(true);
  });

  it('до посилення розбійники звичайні', () => {
    const battle = mineBattle(nextToMine('hard', false));
    expect(battle.stacks.every((s) => s.bonus === null)).toBe(true);
    expect(getBattleView({ ...nextToMine('hard', false), activeBattle: battle }, config)!.hardening).toBeNull();
    expect(getWorldView(nextToMine('hard', false), config).armies.every((a) => a.hardening === null)).toBe(true);
  });

  it('уцілілі рахуються за новим HP: загін не «росте» після битви', () => {
    const s = nextToMine('hard');
    const battle = { ...mineBattle(s), status: 'finished' as const, winner: 'defender' as const, endReason: 'broken' as const };
    const after = applyBattleResult(s, battle, config);
    const before = s.armies.find((a) => a.ownerId === 'bandits' && a.unitStacks.length === 2)!;
    expect(after.armies.find((a) => a.id === before.id)!.unitStacks.map((x) => x.count)).toEqual(before.unitStacks.map((x) => x.count));
  });

  it('запит кампанії віддає складність', () => {
    expect(getCampaignView(createInitialGameState(config, { difficulty: 'easy' }), config)).toMatchObject({
      difficulty: 'easy',
      banditUpgrade: { turn: 20 },
    });
  });

  it('конфігурація: посилення — не пізніше останнього ходу місії', () => {
    const broken = structuredClone(gameConfigInput) as unknown as { difficulty: { easy: { banditUpgrade: { turn: number } } } };
    broken.difficulty.easy.banditUpgrade.turn = 31;
    expect(validateGameConfig(broken).ok).toBe(false);
  });
});
