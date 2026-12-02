import type { SaveRecord, SaveStore } from '../../application/save/saveGame';

/** Файл автозбереження у файловій системі браузера (OPFS), перезаписується після кожної дії й кожного ходу (I-24). */
export const AUTOSAVE_FILE = 'avtosave';
/** Ключ запасного сховища, якщо браузер не має OPFS. */
export const AUTOSAVE_KEY = 'eldarion.save.auto';

/** Мінімум OPFS, який потрібен збереженню (зручно підмінити в тестах). */
export interface SaveDirectory {
  getFileHandle(name: string, options?: { create?: boolean }): Promise<{
    getFile(): Promise<{ text(): Promise<string> }>;
    createWritable?: () => Promise<{ write(data: string): Promise<void>; close(): Promise<void> }>;
  }>;
}

type KeyValueStorage = Pick<Storage, 'getItem' | 'setItem'>;

function parse(raw: string): unknown {
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    // Непрочитаний JSON валідація в Application визнає пошкодженим.
    return raw;
  }
}

/**
 * Автозбереження у файл `avtosave` в OPFS: запис іде в тимчасову копію й підміняє файл
 * лише після close(), тож обірваний запис не псує попереднє збереження. Записи
 * виконуються по черзі, останній завжди перемагає.
 */
export function createFileSaveStore(getDirectory: () => Promise<SaveDirectory>): SaveStore {
  let queue: Promise<unknown> = Promise.resolve();
  return {
    write(record: SaveRecord) {
      const job = queue.then(async () => {
        try {
          const file = await (await getDirectory()).getFileHandle(AUTOSAVE_FILE, { create: true });
          if (!file.createWritable) return false;
          const writable = await file.createWritable();
          await writable.write(JSON.stringify(record));
          await writable.close();
          return true;
        } catch {
          return false;
        }
      });
      queue = job;
      return job;
    },
    async read() {
      await queue;
      try {
        const file = await (await getDirectory()).getFileHandle(AUTOSAVE_FILE);
        return parse(await (await file.getFile()).text());
      } catch {
        return undefined;
      }
    },
  };
}

/** Запасне сховище на Web Storage (браузери без OPFS). */
export function createLocalSaveStore(storage: KeyValueStorage | null): SaveStore {
  return {
    write(record: SaveRecord) {
      if (!storage) return Promise.resolve(false);
      try {
        storage.setItem(AUTOSAVE_KEY, JSON.stringify(record));
        return Promise.resolve(true);
      } catch {
        return Promise.resolve(false);
      }
    },
    read() {
      const raw = storage?.getItem(AUTOSAVE_KEY) ?? null;
      return Promise.resolve(raw === null ? undefined : parse(raw));
    },
  };
}

/** Сховище для браузера: файл `avtosave` в OPFS, а без підтримки OPFS — localStorage. */
export function createBrowserSaveStore(): SaveStore {
  const storage = typeof navigator === 'undefined' ? undefined : navigator.storage;
  const writableSupported =
    typeof FileSystemFileHandle !== 'undefined' && 'createWritable' in FileSystemFileHandle.prototype;
  if (storage && typeof storage.getDirectory === 'function' && writableSupported) {
    return createFileSaveStore(() => storage.getDirectory() as Promise<SaveDirectory>);
  }
  return createLocalSaveStore(webStorage());
}

function webStorage(): KeyValueStorage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}
