import { z } from 'zod';
import { armySchema, type Army } from '../army/army';
import type { UnitStack } from '../army/unitStack';
import { battleStateSchema } from '../battle/battle';
import { campaignStateSchema, emptyCampaign } from '../campaign/campaignDefinition';
import { difficultySchema, type Difficulty } from '../campaign/difficulty';
import { buildWorld, guardArmyId } from '../campaign/scenario';
import type { GameConfig } from '../config/gameConfig';
import { heroNameSchema, heroSchema, type Hero } from '../hero/hero';
import { createInitialSettlement } from '../settlement/initialSettlement';
import { settlementSchema, type Settlement } from '../settlement/settlement';
import { idSchema, nonNegativeIntSchema, positiveIntSchema, type Id } from '../shared/schema';
import { exploredSchema, revealAround, unexplored } from '../world/fog';
import { worldStateSchema } from '../world/world';

/** Поточна версія формату стану (TECHNICAL_DESIGN.md §12). */
export const GAME_STATE_SCHEMA_VERSION = 1;

/**
 * Глобальний стан гри (TECHNICAL_DESIGN.md §6).
 *
 * Поля додаються поетапно; до Етапу 8 (збереження) формат може змінюватися без міграцій.
 * Бойова математика й AI детерміновані, тож окремий RNG у стані поки не потрібен (I-27).
 */
export const gameStateSchema = z.object({
  schemaVersion: z.literal(GAME_STATE_SCHEMA_VERSION),
  turn: positiveIntSchema,
  /** Складність, обрана перед новою грою; у збереженнях до I-28 — звичайна. */
  difficulty: difficultySchema.default('normal'),
  activePlayerId: idSchema,
  world: worldStateSchema,
  /** Туман війни (I-24): розвідані клітини гравця `activePlayerId`, рядок «0»/«1» по клітинах. */
  explored: exploredSchema,
  heroes: z.array(heroSchema),
  armies: z.array(armySchema),
  settlements: z.array(settlementSchema),
  /** Хід, для якого вже виконано економічну фазу; захищає від повторного нарахування (§8). */
  lastEconomyTurn: nonNegativeIntSchema,
  /** Лічильник для детермінованих ID нових сутностей (споруд тощо). */
  nextId: positiveIntSchema,
  /** Поточна битва (Етап 6); завершена лишається до закриття вікна результату. */
  activeBattle: battleStateSchema.nullable().default(null),
  /** Цілі, події й результат місії (Етап 7); старі збереження отримують порожній стан. */
  campaign: campaignStateSchema.default(emptyCampaign),
});
export type GameState = z.infer<typeof gameStateSchema>;

export interface NewGameOptions {
  /** Ім'я героя з вікна «Нова гра»; за замовчуванням — зі сценарію. */
  readonly heroName?: string;
  /** За замовчуванням — звичайна. */
  readonly difficulty?: Difficulty;
}

function stacksFrom(specs: readonly { unitTypeId: Id; count: number }[], prefix: string, morale: number): UnitStack[] {
  return specs.map((spec, index) => ({
    id: `${prefix}-stack-${index + 1}`,
    unitTypeId: spec.unitTypeId,
    count: spec.count,
    morale,
  }));
}

/**
 * Запас руху армії на хід: база + бонус «Логістики» героя (GAME_BALANCE.md §11, §13).
 * Герой, чию армію знищено, кілька ходів не рухається.
 */
export function movementAllowance(army: Army, heroes: readonly Hero[], config: GameConfig): number {
  if (army.stationary) return 0;
  const hero = army.heroId === null ? undefined : heroes.find((h) => h.id === army.heroId);
  if (hero && hero.recoveryTurnsRemaining > 0) return 0;
  return config.world.baseMovement + (hero?.skills.includes('logistics') ? config.world.logisticsBonus : 0);
}

export function createInitialGameState(config: GameConfig, options: NewGameOptions = {}): GameState {
  const scenario = config.scenario;
  const settlement = createInitialSettlement(config);
  const parsedName = heroNameSchema.safeParse(options.heroName ?? scenario.hero.defaultName);
  const hero: Hero = {
    id: scenario.hero.id,
    ownerId: scenario.playerId,
    name: parsedName.success ? parsedName.data : scenario.hero.defaultName,
    skills: [...scenario.hero.skills],
    armyId: scenario.playerArmy.id,
    recoveryTurnsRemaining: 0,
  };

  const playerArmy: Army = {
    id: scenario.playerArmy.id,
    ownerId: scenario.playerId,
    position: { ...settlement.position },
    heroId: hero.id,
    unitStacks: stacksFrom(scenario.playerArmy.stacks, scenario.playerArmy.id, scenario.startingMorale),
    movementRemaining: 0,
    stationary: false,
  };
  playerArmy.movementRemaining = movementAllowance(playerArmy, [hero], config);

  const guards: Army[] = scenario.objects.flatMap((object) =>
    object.guard
      ? [
          {
            id: guardArmyId(object.id),
            ownerId: object.guard.ownerId,
            position: { ...object.position },
            heroId: null,
            unitStacks: stacksFrom(object.guard.stacks, guardArmyId(object.id), scenario.startingMorale),
            movementRemaining: 0,
            stationary: true,
          },
        ]
      : [],
  );

  const world = buildWorld(scenario);
  return {
    schemaVersion: GAME_STATE_SCHEMA_VERSION,
    turn: 1,
    difficulty: options.difficulty ?? 'normal',
    activePlayerId: scenario.playerId,
    world,
    explored: revealAround(unexplored(world), world, [settlement.position], config.world.startVisionRadius),
    heroes: [hero],
    armies: [playerArmy, ...guards],
    settlements: [settlement],
    lastEconomyTurn: 0,
    nextId: 1,
    activeBattle: null,
    campaign: emptyCampaign(),
  };
}

export function findSettlement(state: GameState, settlementId: Id): Settlement | undefined {
  return state.settlements.find((settlement) => settlement.id === settlementId);
}

export function findArmy(state: GameState, armyId: Id): Army | undefined {
  return state.armies.find((army) => army.id === armyId);
}

export function findHero(state: GameState, heroId: Id): Hero | undefined {
  return state.heroes.find((hero) => hero.id === heroId);
}

/** Головне поселення гравця — перше з тих, що йому належать; туди йде дохід об'єктів. */
export function mainSettlementOf(state: GameState, ownerId: Id): Settlement | undefined {
  return state.settlements.find((settlement) => settlement.ownerId === ownerId);
}

export function replaceSettlement(state: GameState, settlement: Settlement): GameState {
  return {
    ...state,
    settlements: state.settlements.map((s) => (s.id === settlement.id ? settlement : s)),
  };
}

/** Видає новий унікальний ID і повертає стан із наступним значенням лічильника. */
export function allocateId(state: GameState, prefix: string): { id: Id; state: GameState } {
  return { id: `${prefix}-${state.nextId}`, state: { ...state, nextId: state.nextId + 1 } };
}
