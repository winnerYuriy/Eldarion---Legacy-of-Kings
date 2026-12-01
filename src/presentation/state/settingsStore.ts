import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import {
  DEFAULT_SETTINGS,
  SETTINGS_STORAGE_KEY,
  clampVolume,
  sanitizeSettings,
  type Settings,
} from './settings';

interface SettingsState extends Settings {
  setMusicVolume: (value: number) => void;
  setEffectsVolume: (value: number) => void;
  setShowIntro: (value: boolean) => void;
  resetSettings: () => void;
}

export const useSettingsStore = create<SettingsState>()(
  persist(
    (set) => ({
      ...DEFAULT_SETTINGS,
      setMusicVolume: (value) => set({ musicVolume: clampVolume(value) }),
      setEffectsVolume: (value) => set({ effectsVolume: clampVolume(value) }),
      setShowIntro: (value) => set({ showIntro: value }),
      resetSettings: () => set({ ...DEFAULT_SETTINGS }),
    }),
    {
      name: SETTINGS_STORAGE_KEY,
      version: 1,
      storage: createJSONStorage(() => localStorage),
      partialize: ({ musicVolume, effectsVolume, showIntro }) => ({ musicVolume, effectsVolume, showIntro }),
      merge: (persisted, current) => ({ ...current, ...sanitizeSettings(persisted) }),
    },
  ),
);
