import { describe, expect, it } from 'vitest';
import { createSaveRecord, readSave, type SaveRecord, type SaveStore } from '../../src/application/save/saveGame';
import { createGameSession } from '../../src/application/session/gameSession';
import { createInitialGameState, type GameState } from '../../src/domain/game/gameState';
import { loadGameConfig } from '../../src/infrastructure/config/loadGameConfig';
import { AUTOSAVE_KEY, createLocalSaveStore } from '../../src/infrastructure/save/localSaveStore';

const config = loadGameConfig();
const META = { gameVersion: '0.1.0', savedAt: '2026-12-02T10:00:00.000Z' };

/** Web Storage у пам'яті: JSON проходить так само, як у браузері. */
function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      data.set(key, value);
    },
  };
}

describe('автозбереження після «Завершити хід» (I-24)', () => {
  it('сесія зберігає стан нового ходу після кожного завершення ходу', () => {
    const saved: GameState[] = [];
    const session = createGameSession(config, createInitialGameState(config), {
      autosave: (state) => {
        saved.push(state);
        return true;
      },
    });
    expect(session.getSnapshot().lastAutosave).toBeNull();
    // Команди всередині ходу не зберігаються.
    session.execute({ type: 'MoveArmy', armyId: 'army-player', x: 7, y: 18 });
    expect(saved).toHaveLength(0);

    session.endTurn();
    session.endTurn();
    expect(saved.map((s) => s.turn)).toEqual([2, 3]);
    expect(saved[1]).toBe(session.getSnapshot().state);
    expect(session.getSnapshot().lastAutosave).toEqual({ turn: 3, ok: true });
  });

  it('збій сховища не ламає гру: хід завершено, позначка про невдачу', () => {
    const session = createGameSession(config, createInitialGameState(config), {
      autosave: () => {
        throw new Error('quota');
      },
    });
    expect(session.endTurn().ok).toBe(true);
    expect(session.getSnapshot().state.turn).toBe(2);
    expect(session.getSnapshot().lastAutosave).toEqual({ turn: 2, ok: false });
  });

  it('запис → localStorage → читання повертає той самий стан', () => {
    const storage = memoryStorage();
    const store = createLocalSaveStore(storage);
    const session = createGameSession(config, createInitialGameState(config, { heroName: 'Олеся' }), {
      autosave: (state) => store.write(createSaveRecord(state, config, META)),
    });
    session.execute({ type: 'MoveArmy', armyId: 'army-player', x: 9, y: 18 });
    session.endTurn();

    expect(storage.data.has(AUTOSAVE_KEY)).toBe(true);
    const read = readSave(store, config);
    expect(read.status).toBe('ok');
    if (read.status !== 'ok') return;
    expect(read.record.summary).toEqual({ scenarioId: 'scenario_01_exile', heroName: 'Олеся', turn: 2 });
    expect(read.record.state).toEqual(session.getSnapshot().state);

    // Відновлена сесія продовжує з того самого місця.
    const resumed = createGameSession(config, read.record.state);
    expect(resumed.getSnapshot().state.armies.find((a) => a.id === 'army-player')?.position).toEqual({ x: 9, y: 18 });
  });

  it('порожнє, зіпсоване, чужого сценарію чи формату — не завантажується', () => {
    expect(readSave(createLocalSaveStore(memoryStorage()), config).status).toBe('empty');
    expect(readSave(createLocalSaveStore(memoryStorage({ [AUTOSAVE_KEY]: '{not json' })), config).status).toBe('corrupted');

    const record: SaveRecord = createSaveRecord(createInitialGameState(config), config, META);
    const storeWith = (value: unknown): SaveStore => ({ write: () => true, read: () => value });
    expect(readSave(storeWith(record), config).status).toBe('ok');
    expect(readSave(storeWith({ ...record, formatVersion: 2 }), config).status).toBe('corrupted');
    expect(readSave(storeWith({ ...record, summary: { ...record.summary, scenarioId: 'other' } }), config).status).toBe('corrupted');
    expect(readSave(storeWith({ ...record, state: { ...record.state, explored: '1' } }), config).status).toBe('corrupted');
    expect(readSave(storeWith({ ...record, state: { ...record.state, turn: -1 } }), config).status).toBe('corrupted');
  });

  it('недоступне сховище: запис повертає false, читання — порожньо', () => {
    const store = createLocalSaveStore(null);
    expect(store.write(createSaveRecord(createInitialGameState(config), config, META))).toBe(false);
    expect(readSave(store, config).status).toBe('empty');
    const full = createLocalSaveStore({
      getItem: () => null,
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
    });
    expect(full.write(createSaveRecord(createInitialGameState(config), config, META))).toBe(false);
  });
});
