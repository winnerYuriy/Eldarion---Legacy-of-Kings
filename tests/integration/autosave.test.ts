import { describe, expect, it } from 'vitest';
import { createSaveRecord, readSave, type SaveRecord, type SaveStore } from '../../src/application/save/saveGame';
import { createGameSession } from '../../src/application/session/gameSession';
import { createInitialGameState, type GameState } from '../../src/domain/game/gameState';
import { loadGameConfig } from '../../src/infrastructure/config/loadGameConfig';
import {
  AUTOSAVE_FILE,
  AUTOSAVE_KEY,
  createFileSaveStore,
  createLocalSaveStore,
  type SaveDirectory,
} from '../../src/infrastructure/save/browserSaveStore';

const config = loadGameConfig();
const META = { gameVersion: '0.1.0', savedAt: '2026-12-02T10:00:00.000Z' };
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

/** Файлова система браузера (OPFS) у пам'яті: запис видно лише після close(), як у браузері. */
function memoryDirectory(initial: Record<string, string> = {}) {
  const files = new Map(Object.entries(initial));
  let writes = 0;
  const directory: SaveDirectory = {
    getFileHandle(name, options) {
      if (!files.has(name) && !options?.create) return Promise.reject(new DOMException('missing', 'NotFoundError'));
      if (!files.has(name)) files.set(name, '');
      return Promise.resolve({
        getFile: () => Promise.resolve({ text: () => Promise.resolve(files.get(name) ?? '') }),
        createWritable: () => {
          let buffer = '';
          return Promise.resolve({
            write: (data: string) => {
              buffer += data;
              return Promise.resolve();
            },
            close: () => {
              files.set(name, buffer);
              writes += 1;
              return Promise.resolve();
            },
          });
        },
      });
    },
  };
  return { files, directory, writes: () => writes };
}

describe('автозбереження у файл avtosave після кожної дії й «Завершити хід» (I-24)', () => {
  it('сесія зберігає стан після кожної вдалої дії й кожного завершення ходу, не чекаючи запису', async () => {
    const saved: GameState[] = [];
    const session = createGameSession(config, createInitialGameState(config), {
      autosave: (state) => {
        saved.push(state);
        return Promise.resolve(true);
      },
    });
    // Вдала дія всередині ходу теж зберігається; невдала — ні.
    expect(session.execute({ type: 'MoveArmy', armyId: 'army-player', x: 7, y: 18 }).ok).toBe(true);
    expect(saved).toHaveLength(1);
    expect(saved[0]?.armies.find((a) => a.id === 'army-player')?.position).toEqual({ x: 7, y: 18 });
    expect(session.execute({ type: 'Nonsense' }).ok).toBe(false);
    expect(saved).toHaveLength(1);

    session.endTurn();
    session.endTurn();
    await flush();
    expect(saved.map((s) => s.turn)).toEqual([1, 2, 3]);
    expect(saved[2]).toBe(session.getSnapshot().state);
    expect(session.getSnapshot().autosaveFailed).toBe(false);
  });

  it('збій сховища не ламає гру: хід завершено, позначка про невдачу; успіх її знімає', async () => {
    let ok = false;
    const session = createGameSession(config, createInitialGameState(config), {
      autosave: () => (ok ? Promise.resolve(true) : Promise.reject(new Error('quota'))),
    });
    expect(session.endTurn().ok).toBe(true);
    expect(session.getSnapshot().state.turn).toBe(2);
    await flush();
    expect(session.getSnapshot().autosaveFailed).toBe(true);
    ok = true;
    session.endTurn();
    await flush();
    expect(session.getSnapshot().autosaveFailed).toBe(false);
  });

  it('файл avtosave перезаписується щоходу; читання повертає останній стан', async () => {
    const disk = memoryDirectory();
    const store = createFileSaveStore(() => Promise.resolve(disk.directory));
    const session = createGameSession(config, createInitialGameState(config, { heroName: 'Олеся' }), {
      autosave: (state) => store.write(createSaveRecord(state, config, META)),
    });
    session.execute({ type: 'MoveArmy', armyId: 'army-player', x: 9, y: 18 });
    session.endTurn();
    session.endTurn();
    await flush();

    expect([...disk.files.keys()]).toEqual([AUTOSAVE_FILE]);
    expect(disk.writes()).toBe(3);
    const read = await readSave(store, config);
    expect(read.status).toBe('ok');
    if (read.status !== 'ok') return;
    expect(read.record.summary).toEqual({ scenarioId: 'scenario_01_exile', heroName: 'Олеся', turn: 3 });
    expect(read.record.state).toEqual(session.getSnapshot().state);

    // Відновлена сесія продовжує з того самого місця.
    const resumed = createGameSession(config, read.record.state);
    expect(resumed.getSnapshot().state.armies.find((a) => a.id === 'army-player')?.position).toEqual({ x: 9, y: 18 });
  });

  it('порожнє, зіпсоване, чужого сценарію чи формату — не завантажується', async () => {
    const fileStore = (files: Record<string, string>) => createFileSaveStore(() => Promise.resolve(memoryDirectory(files).directory));
    expect((await readSave(fileStore({}), config)).status).toBe('empty');
    expect((await readSave(fileStore({ [AUTOSAVE_FILE]: '{not json' }), config)).status).toBe('corrupted');

    const record: SaveRecord = createSaveRecord(createInitialGameState(config), config, META);
    const storeWith = (value: unknown): SaveStore => ({ write: () => Promise.resolve(true), read: () => Promise.resolve(value) });
    expect((await readSave(storeWith(record), config)).status).toBe('ok');
    expect((await readSave(storeWith({ ...record, formatVersion: 2 }), config)).status).toBe('corrupted');
    expect((await readSave(storeWith({ ...record, summary: { ...record.summary, scenarioId: 'other' } }), config)).status).toBe('corrupted');
    expect((await readSave(storeWith({ ...record, state: { ...record.state, explored: '1' } }), config)).status).toBe('corrupted');
    expect((await readSave(storeWith({ ...record, state: { ...record.state, turn: -1 } }), config)).status).toBe('corrupted');
  });

  it('недоступна файлова система: запис повертає false, читання — порожньо', async () => {
    const broken = createFileSaveStore(() => Promise.reject(new Error('SecurityError')));
    expect(await broken.write(createSaveRecord(createInitialGameState(config), config, META))).toBe(false);
    expect((await readSave(broken, config)).status).toBe('empty');
  });

  it('запасне сховище localStorage (браузери без OPFS)', async () => {
    const data = new Map<string, string>();
    const local = createLocalSaveStore({ getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) });
    expect(await local.write(createSaveRecord(createInitialGameState(config), config, META))).toBe(true);
    expect(data.has(AUTOSAVE_KEY)).toBe(true);
    expect((await readSave(local, config)).status).toBe('ok');
    expect(await createLocalSaveStore(null).write(createSaveRecord(createInitialGameState(config), config, META))).toBe(false);
  });
});
