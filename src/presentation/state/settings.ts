import { z } from 'zod';

/** Налаштування гравця. Зберігаються локально в браузері. */
export const settingsSchema = z.object({
  musicVolume: z.int().min(0).max(100),
  effectsVolume: z.int().min(0).max(100),
  /** Показувати вступний ролик після завантаження. */
  showIntro: z.boolean(),
});
export type Settings = z.infer<typeof settingsSchema>;

export const DEFAULT_SETTINGS: Settings = { musicVolume: 70, effectsVolume: 80, showIntro: true };

export const SETTINGS_STORAGE_KEY = 'eldarion.settings';

/**
 * Відновлює налаштування зі сховища. Пошкоджені або застарілі дані не ламають
 * гру: кожне некоректне чи відсутнє поле замінюється значенням за замовчуванням.
 */
export function sanitizeSettings(raw: unknown): Settings {
  const source = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {};
  const pick = <K extends keyof Settings>(key: K): Settings[K] => {
    const field = settingsSchema.shape[key].safeParse(source[key]);
    return field.success ? (field.data as Settings[K]) : DEFAULT_SETTINGS[key];
  };
  return {
    musicVolume: pick('musicVolume'),
    effectsVolume: pick('effectsVolume'),
    showIntro: pick('showIntro'),
  };
}

/** Обмежує гучність діапазоном 0–100 і округлює до цілого. */
export function clampVolume(value: number): number {
  return Number.isFinite(value) ? Math.min(100, Math.max(0, Math.round(value))) : 0;
}
