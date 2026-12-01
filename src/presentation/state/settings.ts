import { z } from 'zod';

/** Налаштування гравця. Зберігаються локально в браузері. */
export const settingsSchema = z.object({
  musicVolume: z.int().min(0).max(100),
  effectsVolume: z.int().min(0).max(100),
});
export type Settings = z.infer<typeof settingsSchema>;

export const DEFAULT_SETTINGS: Settings = { musicVolume: 70, effectsVolume: 80 };

export const SETTINGS_STORAGE_KEY = 'eldarion.settings';

/**
 * Відновлює налаштування зі сховища. Пошкоджені або застарілі дані не ламають
 * гру: кожне некоректне поле замінюється значенням за замовчуванням.
 */
export function sanitizeSettings(raw: unknown): Settings {
  const source = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {};
  const result = { ...DEFAULT_SETTINGS };
  for (const key of Object.keys(DEFAULT_SETTINGS) as (keyof Settings)[]) {
    const parsed = settingsSchema.shape[key].safeParse(source[key]);
    if (parsed.success) result[key] = parsed.data;
  }
  return result;
}

/** Обмежує гучність діапазоном 0–100 і округлює до цілого. */
export function clampVolume(value: number): number {
  return Number.isFinite(value) ? Math.min(100, Math.max(0, Math.round(value))) : 0;
}
