import { describe, expect, it } from 'vitest';
import { testConfig } from '../../../tests/fixtures/config';
import { createInitialGameState, findArmy, type GameState } from '../game/gameState';
import type { Result } from '../shared/result';
import type { GridPosition } from '../shared/schema';
import type { BattleMap, BattleSide, BattleStack, BattleState } from './battle';
import { attackBattleStack, defendBattleStack, moveBattleStack, waitBattleStack } from './battleActions';
import { chooseAiAction } from './battleAi';
import { applyBattleAction } from './battleActions';
import { hasLineOfSight, reachableBattleCells } from './battleGeometry';
import { applyBattleResult } from './battleResolution';
import { battleMapFor, deploymentCells, startBattle } from './battleSetup';
import { computeDamage, stackCount, type DamageInput } from './damage';
import { findUnitDefinition } from '../config/gameConfig';

const config = testConfig();
const rules = config.battle;

function value<T>(result: Result<T>): T {
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  return result.value;
}

function errorCode<T>(result: Result<T>): string | undefined {
  return result.ok ? undefined : result.errors[0]?.code;
}

function unit(id: string) {
  const definition = findUnitDefinition(config, id);
  if (!definition) throw new Error(id);
  return definition;
}

function plainMap(patch: Record<string, BattleMap['tiles'][number]> = {}): BattleMap {
  const tiles = Array.from({ length: rules.width * rules.height }, (_, i) => {
    const x = i % rules.width;
    const y = Math.floor(i / rules.width);
    return patch[`${x},${y}`] ?? 'plain';
  });
  return { templateId: 'plain', width: rules.width, height: rules.height, tiles };
}

function stack(id: string, side: BattleSide, unitTypeId: string, count: number, position: GridPosition, patch: Partial<BattleStack> = {}): BattleStack {
  return {
    id,
    armyId: `${side}-army`,
    side,
    unitTypeId,
    currentHp: count * unit(unitTypeId).hp,
    initialCount: count,
    countAtRoundStart: count,
    morale: 70,
    position,
    activated: false,
    actionPoints: 0,
    attacked: false,
    defending: false,
    tactics: false,
    ...patch,
  };
}

function battleOf(stacks: BattleStack[], patch: Partial<BattleState> = {}): BattleState {
  return {
    id: 'battle-test',
    round: 1,
    activeSide: 'attacker',
    activeStackId: null,
    status: 'inProgress',
    winner: null,
    position: { x: 0, y: 0 },
    objectId: null,
    sides: { attacker: { ownerId: 'player', armyIds: ['attacker-army'] }, defender: { ownerId: 'bandits', armyIds: ['defender-army'] } },
    map: plainMap(),
    stacks,
    log: [],
    ...patch,
  };
}

const at = (battle: BattleState, id: string) => {
  const found = battle.stacks.find((s) => s.id === id);
  if (!found) throw new Error(id);
  return found;
};

describe('шкода (GAME_BALANCE.md §9.3)', () => {
  const base = (patch: Partial<DamageInput> = {}): DamageInput => ({
    attacker: stack('a', 'attacker', 'militia', 8, { x: 0, y: 0 }),
    attackerUnit: unit('militia'),
    target: stack('t', 'defender', 'militia', 8, { x: 1, y: 0 }),
    targetUnit: unit('militia'),
    attackerTerrain: 'plain',
    targetTerrain: 'plain',
    ranged: false,
    retaliation: false,
    flank: false,
    ...patch,
  });

  it('за бійця: max(1, атака − floor(броня × 0.5)), помножене на живих бійців', () => {
    expect(computeDamage(base(), rules)).toBe(24); // (3 − 0) × 8
    const spears = stack('s', 'attacker', 'spearman', 10, { x: 0, y: 0 });
    const shields = stack('t', 'defender', 'shieldbearer', 5, { x: 1, y: 0 });
    expect(computeDamage(base({ attacker: spears, attackerUnit: unit('spearman'), target: shields, targetUnit: unit('shieldbearer') }), rules)).toBe(30);
    // «Захист»: броня 4 × 1.5 = 6 → 5 − 3 = 2 за бійця.
    const defending = { ...shields, defending: true };
    expect(computeDamage(base({ attacker: spears, attackerUnit: unit('spearman'), target: defending, targetUnit: unit('shieldbearer') }), rules)).toBe(20);
  });

  it('модифікатори: фланг, місцевість, висота стрільця, «Тактика», Shaken, відповідь', () => {
    expect(computeDamage(base({ flank: true }), rules)).toBe(30); // 24 × 1.25
    expect(computeDamage(base({ targetTerrain: 'forest' }), rules)).toBe(19); // 24 × 0.8 = 19.2
    expect(computeDamage(base({ targetTerrain: 'fortification' }), rules)).toBe(17); // 24 × 0.7 = 16.8
    const archers = stack('a', 'attacker', 'archer', 5, { x: 0, y: 0 });
    const shot = { attacker: archers, attackerUnit: unit('archer'), ranged: true };
    expect(computeDamage(base({ ...shot, attackerTerrain: 'hill' }), rules)).toBe(23); // 4 × 5 × 1.15
    expect(computeDamage(base({ ...shot, attackerTerrain: 'hill', targetTerrain: 'hill' }), rules)).toBe(18); // 20 × 0.9
    expect(computeDamage(base({ ...shot, flank: true }), rules)).toBe(20); // дальня атака без флангу
    expect(computeDamage(base({ attacker: { ...base().attacker, tactics: true } }), rules)).toBe(26); // 26.4
    expect(computeDamage(base({ attacker: { ...base().attacker, morale: 20 } }), rules)).toBe(18); // 24 × 0.75
    expect(computeDamage(base({ retaliation: true, flank: true }), rules)).toBe(12); // відповідь без флангу
  });

  it('порядок кроків і одне округлення наприкінці; мінімум 1', () => {
    // 24 × 1.25 × 0.8 × 1.1 × 0.75 = 19.8 → 20
    const shakenTactics = { ...base().attacker, tactics: true, morale: 10 };
    expect(computeDamage(base({ attacker: shakenTactics, flank: true, targetTerrain: 'forest' }), rules)).toBe(20);
    const lone = stack('a', 'attacker', 'militia', 1, { x: 0, y: 0 }, { morale: 5 });
    const shields = stack('t', 'defender', 'shieldbearer', 5, { x: 1, y: 0 });
    expect(computeDamage(base({ attacker: lone, target: shields, targetUnit: unit('shieldbearer'), retaliation: true }), rules)).toBe(1);
  });

  it('чисельність загону — ceil(currentHp / hp)', () => {
    expect(stackCount({ currentHp: 21 }, unit('militia'))).toBe(3);
    expect(stackCount({ currentHp: 20 }, unit('militia'))).toBe(2);
    expect(stackCount({ currentHp: 0 }, unit('militia'))).toBe(0);
  });
});

describe('карта, рух і видимість (§9.7, §9.8, §10)', () => {
  it('розстановка: нападник — стовпці 0–1, захисник — 11–10, зверху вниз', () => {
    const map = plainMap();
    expect(deploymentCells(map, 'attacker', rules).slice(0, 9)).toEqual([
      ...Array.from({ length: 8 }, (_, y) => ({ x: 0, y })),
      { x: 1, y: 0 },
    ]);
    expect(deploymentCells(map, 'defender', rules)[0]).toEqual({ x: 11, y: 0 });
    expect(deploymentCells(map, 'defender', rules)[8]).toEqual({ x: 10, y: 0 });
  });

  it('рух: у межах «Руху», ліс дорожчий, крізь загони не пройти', () => {
    const map = plainMap({ '1,0': 'forest', '1,1': 'forest', '1,2': 'forest' });
    const mover = stack('m', 'attacker', 'militia', 5, { x: 0, y: 1 });
    const blocker = stack('b', 'defender', 'militia', 5, { x: 0, y: 2 });
    const reach = reachableBattleCells(battleOf([mover, blocker], { map }), mover, unit('militia'), rules);
    const cost = (x: number, y: number) => reach.find((c) => c.position.x === x && c.position.y === y)?.cost;
    expect(cost(1, 1)).toBe(2); // ліс: 1 + 1
    expect(cost(2, 1)).toBe(3); // ліс, потім рівнина
    expect(cost(3, 1)).toBeUndefined(); // через ліс уже не вистачає
    expect(cost(0, 2)).toBeUndefined(); // зайнято
    expect(cost(4, 1)).toBeUndefined(); // далі за «Рух» 3
  });

  it('пряма видимість блокується непрохідними клітинами, не загонами', () => {
    const map = plainMap({ '3,0': 'impassable' });
    expect(hasLineOfSight(map, { x: 0, y: 0 }, { x: 5, y: 0 })).toBe(false);
    expect(hasLineOfSight(map, { x: 0, y: 1 }, { x: 5, y: 1 })).toBe(true);
  });
});

describe('черговість і дії (§9.1, §9.2)', () => {
  const duel = () =>
    battleOf([
      stack('a1', 'attacker', 'militia', 8, { x: 0, y: 0 }),
      stack('a2', 'attacker', 'militia', 8, { x: 0, y: 2 }),
      stack('d1', 'defender', 'militia', 6, { x: 11, y: 0 }),
    ]);

  it('сторони діють по одному загону по черзі; без ОД активація завершується', () => {
    let b = value(moveBattleStack(duel(), 'a1', { x: 3, y: 0 }, config));
    expect(b.activeStackId).toBe('a1');
    expect(errorCode(waitBattleStack(b, 'a2', config))).toBe('ANOTHER_STACK_ACTIVE');
    b = value(moveBattleStack(b, 'a1', { x: 6, y: 0 }, config));
    expect(at(b, 'a1').activated).toBe(true);
    expect(b.activeSide).toBe('defender');
    expect(errorCode(waitBattleStack(b, 'a2', config))).toBe('BATTLE_NOT_YOUR_TURN');
    b = value(waitBattleStack(b, 'd1', config));
    // У захисника більше нікого — нападник активує решту підряд.
    expect(b.activeSide).toBe('attacker');
    expect(errorCode(waitBattleStack(b, 'a1', config))).toBe('STACK_ALREADY_ACTIVATED');
    b = value(defendBattleStack(b, 'a2', config));
    expect(at(b, 'a2').defending).toBe(true);
    expect(errorCode(defendBattleStack(b, 'a2', config))).toBe('ALREADY_DEFENDING');
    b = value(waitBattleStack(b, 'a2', config));
    // Новий раунд: усі знову можуть діяти, першим — нападник.
    expect(b.round).toBe(2);
    expect(b.activeSide).toBe('attacker');
    expect(b.stacks.every((s) => !s.activated)).toBe(true);
  });

  it('«Захист» тримається до наступної активації загону', () => {
    let b = value(defendBattleStack(duel(), 'a1', config));
    b = value(waitBattleStack(b, 'a1', config));
    expect(at(b, 'a1').defending).toBe(true);
    b = value(waitBattleStack(b, 'd1', config));
    b = value(waitBattleStack(b, 'a2', config));
    expect(at(b, 'a1').defending).toBe(true); // раунд 2 — ще не діяв
    b = value(waitBattleStack(b, 'a1', config));
    expect(at(b, 'a1').defending).toBe(false);
  });

  it('атака: перевірка дальності, одна атака за активацію, відповідь у ближньому бою', () => {
    const b0 = battleOf([
      stack('a', 'attacker', 'militia', 8, { x: 5, y: 3 }),
      stack('d', 'defender', 'militia', 6, { x: 6, y: 3 }),
      stack('far', 'defender', 'militia', 6, { x: 9, y: 3 }),
    ]);
    expect(errorCode(attackBattleStack(b0, 'a', 'far', config))).toBe('TARGET_OUT_OF_RANGE');
    const b = value(attackBattleStack(b0, 'a', 'd', config));
    // 24 шкоди: з 60 HP лишилося 36 → 4 бійці (загинуло 2); відповідь: (3 − 0) × 4 × 0.5 = 6.
    expect(at(b, 'd').currentHp).toBe(36);
    expect(at(b, 'a').currentHp).toBe(80 - 6);
    expect(b.log.filter((e) => e.kind === 'attack')).toMatchObject([
      { stackId: 'a', targetId: 'd', damage: 24, killed: 2, retaliation: false },
      { stackId: 'd', targetId: 'a', damage: 6, killed: 0, retaliation: true },
    ]);
    expect(errorCode(attackBattleStack(b, 'a', 'd', config))).toBe('ALREADY_ATTACKED');
  });

  it('стрілець б\'є здалеку без відповіді; поруч — ближня атака з відповіддю', () => {
    const b0 = battleOf([
      stack('arch', 'attacker', 'archer', 5, { x: 2, y: 3 }),
      stack('d', 'defender', 'militia', 6, { x: 6, y: 3 }),
    ]);
    const b = value(attackBattleStack(b0, 'arch', 'd', config));
    expect(at(b, 'arch').currentHp).toBe(50);
    expect(b.log.filter((e) => e.kind === 'attack')).toHaveLength(1);
    const walled = battleOf(b0.stacks, { map: plainMap({ '4,3': 'impassable' }) });
    expect(errorCode(attackBattleStack(walled, 'arch', 'd', config))).toBe('NO_LINE_OF_SIGHT');
  });

  it('загиблі віднімаються, знищений загін зникає, сусіди втрачають мораль; перемога завершує битву', () => {
    const b0 = battleOf([
      stack('a', 'attacker', 'spearman', 20, { x: 5, y: 3 }),
      stack('d', 'defender', 'militia', 3, { x: 6, y: 3 }),
      stack('d2', 'defender', 'militia', 3, { x: 7, y: 3 }),
    ]);
    const b = value(attackBattleStack(b0, 'a', 'd', config));
    expect(at(b, 'd').currentHp).toBe(0);
    expect(at(b, 'd2').morale).toBe(62); // −8 за знищений загін поруч
    expect(b.status).toBe('inProgress');

    const last = battleOf([stack('a', 'attacker', 'spearman', 20, { x: 5, y: 3 }), stack('d', 'defender', 'militia', 3, { x: 6, y: 3 })]);
    const won = value(attackBattleStack(last, 'a', 'd', config));
    expect(won).toMatchObject({ status: 'finished', winner: 'attacker' });
    expect(at(won, 'a').morale).toBe(75); // +5 за перемогу
    expect(errorCode(waitBattleStack(won, 'a', config))).toBe('BATTLE_FINISHED');
  });

  it('фланг: ціль поруч з іншим загоном сторони атакувальника', () => {
    const b0 = battleOf([
      stack('a', 'attacker', 'militia', 8, { x: 5, y: 3 }),
      stack('a2', 'attacker', 'militia', 8, { x: 6, y: 4 }),
      stack('d', 'defender', 'militia', 20, { x: 6, y: 3 }),
    ]);
    const b = value(attackBattleStack(b0, 'a', 'd', config));
    expect(b.log.find((e) => e.kind === 'attack')).toMatchObject({ flank: true, damage: 30 });
  });
});

describe('мораль (§9.6)', () => {
  it('Shaken-загін першим не атакує, але відповідає ×0.75', () => {
    const b0 = battleOf([
      stack('a', 'attacker', 'militia', 8, { x: 5, y: 3 }, { morale: 20 }),
      stack('d', 'defender', 'militia', 8, { x: 6, y: 3 }, { morale: 20 }),
    ]);
    expect(errorCode(attackBattleStack(b0, 'a', 'd', config))).toBe('STACK_SHAKEN');
    const brave = battleOf([stack('a', 'attacker', 'militia', 8, { x: 5, y: 3 }), b0.stacks[1] as BattleStack]);
    const b = value(attackBattleStack(brave, 'a', 'd', config));
    // Відповідь: 3 × 6 бійців × 0.75 × 0.5 = 6.75 → 7.
    expect(b.log.filter((e) => e.kind === 'attack')[1]).toMatchObject({ retaliation: true, damage: 7 });
  });

  it('загін з моралью 0 пропускає активацію й не відповідає', () => {
    const b0 = battleOf([
      stack('a', 'attacker', 'militia', 8, { x: 5, y: 3 }),
      stack('d', 'defender', 'militia', 8, { x: 6, y: 3 }, { morale: 0 }),
    ]);
    const b = value(attackBattleStack(b0, 'a', 'd', config));
    expect(b.log.filter((e) => e.kind === 'attack')).toHaveLength(1);
    const afterRound = value(waitBattleStack(b, 'a', config));
    // Захисник не може діяти — одразу новий раунд, його активацію пропущено.
    expect(afterRound.round).toBe(2);
    expect(afterRound.log).toContainEqual({ kind: 'skip', stackId: 'd' });
    expect(errorCode(waitBattleStack({ ...afterRound, activeSide: 'defender' }, 'd', config))).toBe('STACK_ALREADY_ACTIVATED');
  });

  it('втрата 25% чисельності за раунд — −10 моралі наприкінці раунду', () => {
    const b0 = battleOf([
      stack('a', 'attacker', 'militia', 8, { x: 5, y: 3 }),
      stack('d', 'defender', 'militia', 8, { x: 6, y: 3 }),
    ]);
    let b = value(attackBattleStack(b0, 'a', 'd', config)); // −24 HP: 8 → 6 бійців (25%)
    b = value(waitBattleStack(b, 'a', config));
    b = value(waitBattleStack(b, 'd', config));
    expect(b.round).toBe(2);
    expect(at(b, 'd').morale).toBe(60);
    expect(at(b, 'a').morale).toBe(70); // відповідь забрала 12 HP — 1 боєць з 8, менше 25%
  });

  it('нічия після 30 раундів без переможця', () => {
    let b = battleOf([stack('a', 'attacker', 'militia', 8, { x: 0, y: 0 }), stack('d', 'defender', 'militia', 8, { x: 11, y: 7 })]);
    for (let i = 0; i < 30; i++) {
      b = value(waitBattleStack(b, 'a', config));
      if (b.status === 'finished') break;
      b = value(waitBattleStack(b, 'd', config));
    }
    expect(b).toMatchObject({ status: 'finished', winner: null, round: 30 });
  });
});

describe('початок битви й результат для кампанії (I-26)', () => {
  /** Герой стоїть поруч з лісовим табором (22, 6) з повним запасом руху. */
  function nextToCamp(stacks?: { unitTypeId: string; count: number }[]): GameState {
    const state = createInitialGameState(config);
    return {
      ...state,
      armies: state.armies.map((a) =>
        a.id === 'army-player'
          ? {
              ...a,
              position: { x: 21, y: 6 },
              unitStacks: stacks ? stacks.map((s, i) => ({ id: `p-${i}`, ...s, morale: 70 })) : a.unitStacks,
            }
          : a,
      ),
    };
  }

  it('битва за лісовий табір: шаблон «Ліс», розстановка, нападник ходить першим', () => {
    const b = value(startBattle(nextToCamp(), 'army-player', { x: 22, y: 6 }, 'battle-1', config));
    expect(b.map.templateId).toBe('forest');
    expect(b.objectId).toBe('lumber_camp');
    expect(b.stacks.map((s) => [s.id, s.side, s.position.x, s.position.y, s.currentHp])).toEqual([
      ['army-player-stack-1', 'attacker', 0, 0, 80],
      ['guard-lumber_camp-stack-1', 'defender', 11, 0, 60],
    ]);
    expect(b.stacks[0]?.tactics).toBe(true); // герой має «Тактику»
    expect(b).toMatchObject({ round: 1, activeSide: 'attacker', status: 'inProgress' });
    expect(battleMapFor(createInitialGameState(config), { x: 6, y: 18 }, rules)?.templateId).toBe('fortress');
  });

  it('атакувати можна лише сусідню чужу армію, із загонами й рухом', () => {
    const state = nextToCamp();
    expect(errorCode(startBattle(state, 'army-player', { x: 23, y: 6 }, 'b', config))).toBe('NO_ENEMY_THERE');
    const far = { ...state, armies: state.armies.map((a) => (a.id === 'army-player' ? { ...a, position: { x: 19, y: 6 } } : a)) };
    expect(errorCode(startBattle(far, 'army-player', { x: 22, y: 6 }, 'b', config))).toBe('TARGET_NOT_ADJACENT');
    const tired = { ...state, armies: state.armies.map((a) => (a.id === 'army-player' ? { ...a, movementRemaining: 0 } : a)) };
    expect(errorCode(startBattle(tired, 'army-player', { x: 22, y: 6 }, 'b', config))).toBe('NOT_ENOUGH_MOVEMENT');
    const alone = { ...state, armies: state.armies.map((a) => (a.id === 'army-player' ? { ...a, unitStacks: [] } : a)) };
    expect(errorCode(startBattle(alone, 'army-player', { x: 22, y: 6 }, 'b', config))).toBe('ARMY_HAS_NO_STACKS');
  });

  /** Грає битву до кінця: обидві сторони — простим AI. */
  function playOut(battle: BattleState): BattleState {
    let b = battle;
    for (let i = 0; i < 2000 && b.status === 'inProgress'; i++) {
      const action = chooseAiAction(b, config);
      if (!action) break;
      b = value(applyBattleAction(b, action, config));
    }
    return b;
  }

  it('перемога над охороною: втрати записано, охорону знято, табір захоплено, герой стоїть на ньому', () => {
    const state = nextToCamp([{ unitTypeId: 'spearman', count: 20 }]);
    const b = playOut(value(startBattle(state, 'army-player', { x: 22, y: 6 }, 'battle-1', config)));
    expect(b).toMatchObject({ status: 'finished', winner: 'attacker' });
    const after = applyBattleResult({ ...state, activeBattle: b }, b, config);
    const hero = findArmy(after, 'army-player');
    const survivor = b.stacks.find((s) => s.id === 'p-0');
    expect(hero?.position).toEqual({ x: 22, y: 6 });
    expect(hero?.movementRemaining).toBe(0);
    expect(hero?.unitStacks).toEqual([{ id: 'p-0', unitTypeId: 'spearman', count: stackCount(survivor ?? { currentHp: 0 }, unit('spearman')), morale: survivor?.morale }]);
    expect(findArmy(after, 'guard-lumber_camp')).toBeUndefined();
    expect(after.world.objects.find((o) => o.id === 'lumber_camp')).toMatchObject({ ownerId: 'player', guardArmyId: null });
  });

  it('поразка: армія героя повертається у фортецю, герой 2 ходи не рухається', () => {
    const state = nextToCamp([{ unitTypeId: 'militia', count: 2 }]);
    const b = playOut(value(startBattle(state, 'army-player', { x: 22, y: 6 }, 'battle-1', config)));
    expect(b).toMatchObject({ status: 'finished', winner: 'defender' });
    const after = applyBattleResult({ ...state, activeBattle: b }, b, config);
    expect(findArmy(after, 'army-player')).toMatchObject({ position: { x: 6, y: 18 }, unitStacks: [], movementRemaining: 0 });
    expect(after.heroes[0]?.recoveryTurnsRemaining).toBe(2);
    expect(findArmy(after, 'guard-lumber_camp')?.unitStacks.length).toBe(1);
    expect(after.world.objects.find((o) => o.id === 'lumber_camp')?.ownerId).toBe('bandits');
  });
});
