import type { BattleLogEntry, BattleSide, BattleState } from '../../domain/battle/battle';
import type { SoundId } from './sounds';

/** Які звуки супроводжують ігрові події. Чисті функції: рішення окремо, відтворення — audioEngine.ts. */

export interface TimedSound {
  readonly sound: SoundId;
  /** Затримка від події, секунди. */
  readonly delay: number;
}

const COMMAND_SOUNDS: Readonly<Record<string, SoundId>> = {
  StartConstruction: 'build',
  UpgradeBuilding: 'build',
  UnlockSlot: 'build',
  UpgradeSettlement: 'build',
  DemolishBuilding: 'demolish',
  TradeResource: 'coins',
  QueueEquipment: 'anvil',
  QueueRecruitment: 'recruit',
  UpgradeStack: 'recruit',
};

export function commandSound(type: unknown): SoundId | null {
  return typeof type === 'string' && Object.hasOwn(COMMAND_SOUNDS, type) ? (COMMAND_SOUNDS[type] ?? null) : null;
}

/** Дії битви йдуть миттєво, тож їхні звуки розкладаємо в часі. */
const BATTLE_GAP = 0.26;
const HORN_LENGTH = 1;
/** Довга відповідь суперника не має звучати ще пів хвилини. */
const MAX_BATTLE_SOUNDS = 8;

function logSound(entry: BattleLogEntry, playerSide: BattleSide | null): SoundId | null {
  switch (entry.kind) {
    case 'move':
      return 'step';
    case 'attack':
      return entry.ranged ? 'shot' : 'hit';
    case 'defend':
      return 'guard';
    case 'destroyed':
      return 'fall';
    case 'end':
      return entry.winner === playerSide ? 'victory' : 'defeat';
    default:
      return null;
  }
}

/** Звуки того, що сталося в битві між двома станами; нова битва починається рогом. */
export function battleSounds(before: BattleState | null, after: BattleState | null, playerSide: BattleSide | null): TimedSound[] {
  if (!after) return [];
  const started = before?.id !== after.id;
  const fresh = after.log
    .slice(started ? 0 : before?.log.length)
    .map((entry) => logSound(entry, playerSide))
    .filter((sound) => sound !== null);
  const end = fresh.filter((sound) => sound === 'victory' || sound === 'defeat');
  const actions = fresh.filter((sound) => sound !== 'victory' && sound !== 'defeat').slice(0, MAX_BATTLE_SOUNDS);
  const start = started ? HORN_LENGTH : 0;
  return [
    ...(started ? [{ sound: 'horn' as const, delay: 0 }] : []),
    ...[...actions, ...end].map((sound, i) => ({ sound, delay: start + i * BATTLE_GAP })),
  ];
}
