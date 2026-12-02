import type { SaveRecord, SaveStore } from '../../application/save/saveGame';

/** Ключ автозбереження в localStorage. Етап 8 переносить збереження в IndexedDB (TECHNICAL_DESIGN.md §12). */
export const AUTOSAVE_KEY = 'eldarion.save.auto';

/**
 * Сховище автозбереження на Web Storage. Запис одного ключа атомарний; переповнення
 * чи вимкнене сховище дають false, а не виняток. Непрочитаний JSON повертається як рядок —
 * валідація в Application визнає його пошкодженим.
 */
export function createLocalSaveStore(storage: Pick<Storage, 'getItem' | 'setItem'> | null = safeLocalStorage()): SaveStore {
  return {
    write(record: SaveRecord) {
      if (!storage) return false;
      try {
        storage.setItem(AUTOSAVE_KEY, JSON.stringify(record));
        return true;
      } catch {
        return false;
      }
    },
    read() {
      const raw = storage?.getItem(AUTOSAVE_KEY) ?? null;
      if (raw === null) return undefined;
      try {
        return JSON.parse(raw) as unknown;
      } catch {
        return raw;
      }
    },
  };
}

function safeLocalStorage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}
