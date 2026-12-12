import { battleTileAt, isAlive, type BattleLogEntry, type BattleSide, type BattleState } from '../../domain/battle/battle';
import { attackKind, isFlanked, reachableBattleCells } from '../../domain/battle/battleGeometry';
import { countOf, nextStackOf } from '../../domain/battle/battleFlow';
import type { BattleTerrain } from '../../domain/battle/battleRules';
import { computeDamage, isShaken } from '../../domain/battle/damage';
import { battleUnit } from '../../domain/battle/battleUnit';
import type { BanditUpgrade } from '../../domain/campaign/difficulty';
import type { GameConfig } from '../../domain/config/gameConfig';
import type { GameState } from '../../domain/game/gameState';
import type { GridPosition, Id } from '../../domain/shared/schema';
import { playerSide } from '../battle/battleCommands';

/*
 * Запит екрана битви (TECHNICAL_DESIGN.md §10, §11): готова до показу модель. Досяжні клітини,
 * цілі й прогноз шкоди рахує домен — UI лише відображає й надсилає команди.
 */

export interface BattleTargetView {
  readonly id: Id;
  readonly kind: 'melee' | 'ranged';
  /** Прогноз шкоди атаки (без відповіді). */
  readonly damage: number;
}

export interface BattleStackView {
  readonly id: Id;
  readonly side: BattleSide;
  readonly own: boolean;
  /** Власник армії загону (для зображень і підписів). */
  readonly ownerId: Id;
  readonly unitTypeId: Id;
  readonly count: number;
  readonly initialCount: number;
  readonly hp: number;
  readonly maxHp: number;
  readonly morale: number;
  readonly shaken: boolean;
  readonly position: GridPosition;
  readonly alive: boolean;
  readonly activated: boolean;
  readonly active: boolean;
  readonly actionPoints: number;
  readonly defending: boolean;
  /** Загартований розбійник: характеристики вищі за звичайні (I-28). */
  readonly hardened: boolean;
  /** Гравець може діяти цим загоном просто зараз. */
  readonly canAct: boolean;
  /** Куди загін дійде дією «Рух»; порожньо, якщо рух зараз недоступний. */
  readonly moves: readonly { readonly x: number; readonly y: number; readonly cost: number }[];
  readonly targets: readonly BattleTargetView[];
  readonly canDefend: boolean;
}

export interface BattleLossView {
  readonly unitTypeId: Id;
  readonly initialCount: number;
  readonly count: number;
}

export interface BattleView {
  readonly id: Id;
  readonly round: number;
  readonly maxRounds: number;
  readonly status: 'inProgress' | 'finished';
  /** Результат для гравця; null — битва триває. Нічиїх немає (I-26). */
  readonly outcome: 'victory' | 'defeat' | null;
  /** Чим скінчилася битва: знищенням, відступом через зламаний дух чи після останнього раунду. */
  readonly endReason: 'destroyed' | 'broken' | 'roundLimit' | null;
  readonly playerSide: BattleSide | null;
  readonly activeSide: BattleSide;
  readonly playerTurn: boolean;
  readonly activeStackId: Id | null;
  readonly width: number;
  readonly height: number;
  readonly tiles: readonly BattleTerrain[];
  readonly templateId: Id;
  readonly objectId: Id | null;
  readonly stacks: readonly BattleStackView[];
  /** Надбавка загартованих розбійників у цій битві; null — усі звичайні. */
  readonly hardening: BanditUpgrade | null;
  readonly log: readonly BattleLogEntry[];
  readonly losses: { readonly player: readonly BattleLossView[]; readonly enemy: readonly BattleLossView[] };
}

export function getBattleView(state: GameState, config: GameConfig): BattleView | null {
  const battle: BattleState | null = state.activeBattle;
  if (!battle) return null;
  const human = playerSide(state, battle);
  const playerTurn = battle.status === 'inProgress' && battle.activeSide === human;
  // Чий хід у стороні гравця — визначає ініціатива (I-26).
  const nextId = playerTurn && human ? nextStackOf(battle, human, config)?.id : undefined;

  const stacks = battle.stacks.map((stack): BattleStackView => {
    const unit = battleUnit(config, stack);
    const own = stack.side === human;
    const active = battle.activeStackId === stack.id;
    const canAct = own && stack.id === nextId;
    const actionPoints = active ? stack.actionPoints : canAct ? config.battle.actionPoints : 0;
    const attacked = active && stack.attacked;
    const defending = active ? stack.defending : canAct ? false : stack.defending;
    const ready = canAct && unit !== undefined && actionPoints >= 1;
    const fresh = { ...stack, defending, attacked };

    const moves = ready ? reachableBattleCells(battle, stack, unit, config.battle).map((c) => ({ ...c.position, cost: c.cost })) : [];
    const targets: BattleTargetView[] = [];
    if (ready && !attacked && !isShaken(stack, config.battle)) {
      for (const target of battle.stacks) {
        if (!isAlive(target) || target.side === stack.side) continue;
        const kind = attackKind(battle.map, stack.position, target.position, unit);
        const targetUnit = battleUnit(config, target);
        if (!kind || !targetUnit) continue;
        const damage = computeDamage(
          {
            attacker: fresh,
            attackerUnit: unit,
            target,
            targetUnit,
            attackerTerrain: battleTileAt(battle.map, stack.position) ?? 'plain',
            targetTerrain: battleTileAt(battle.map, target.position) ?? 'plain',
            ranged: kind === 'ranged',
            retaliation: false,
            flank: kind === 'melee' && isFlanked(battle, stack, target),
          },
          config.battle,
        );
        targets.push({ id: target.id, kind, damage });
      }
    }

    return {
      id: stack.id,
      side: stack.side,
      own,
      ownerId: battle.sides[stack.side].ownerId,
      unitTypeId: stack.unitTypeId,
      count: countOf(stack, config),
      initialCount: stack.initialCount,
      hp: stack.currentHp,
      maxHp: stack.initialCount * (unit?.hp ?? 1),
      morale: stack.morale,
      shaken: isShaken(stack, config.battle),
      position: stack.position,
      alive: isAlive(stack),
      activated: stack.activated,
      active,
      actionPoints,
      defending,
      hardened: stack.bonus !== null,
      canAct,
      moves,
      targets,
      canDefend: ready && !defending,
    };
  });

  const losses = (side: BattleSide | null) =>
    stacks
      .filter((s) => side !== null && s.side === side)
      .map(({ unitTypeId, initialCount, count }) => ({ unitTypeId, initialCount, count }));
  const enemySide: BattleSide | null = human === null ? null : human === 'attacker' ? 'defender' : 'attacker';
  const outcome = battle.status !== 'finished' || battle.winner === null ? null : battle.winner === human ? 'victory' : 'defeat';

  return {
    id: battle.id,
    round: battle.round,
    maxRounds: config.battle.maxRounds,
    status: battle.status,
    outcome,
    endReason: battle.endReason,
    playerSide: human,
    activeSide: battle.activeSide,
    playerTurn,
    activeStackId: battle.activeStackId,
    width: battle.map.width,
    height: battle.map.height,
    tiles: battle.map.tiles,
    templateId: battle.map.templateId,
    objectId: battle.objectId,
    stacks,
    hardening: battle.stacks.some((s) => s.bonus) ? config.difficulty[state.difficulty].banditUpgrade : null,
    log: battle.log,
    losses: { player: losses(human), enemy: losses(enemySide) },
  };
}
