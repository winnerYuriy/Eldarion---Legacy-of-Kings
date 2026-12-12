import { beforeEach, describe, expect, it } from 'vitest';
import { MAIN_MENU_IMAGE, MENU_HOTSPOTS, hotspotStyle, menuHotspots } from '../screens/mainMenuLayout';
import { DEFAULT_SETTINGS, clampVolume, sanitizeSettings } from './settings';
import { MENU_WINDOWS, initialUiState, useUiStore } from './uiStore';

describe('навігація між екранами (uiStore)', () => {
  beforeEach(() => {
    useUiStore.setState(initialUiState);
  });

  const state = () => useUiStore.getState();

  it('починається з екрана завантаження', () => {
    expect(state().screen).toBe('loading');
    expect(state().openWindow).toBeNull();
  });

  const toMenu = () => state().finishLoading({ playIntro: false });

  it('завантаження → головне меню, якщо вступ вимкнено; повторний виклик нічого не ламає', () => {
    toMenu();
    expect(state().screen).toBe('mainMenu');
    state().startCampaign();
    toMenu();
    expect(state().screen).toBe('game');
  });

  it('завантаження → вступний ролик → головне меню', () => {
    state().finishLoading({ playIntro: true });
    expect(state().screen).toBe('intro');
    state().showWindow('settings');
    expect(state().openWindow).toBeNull();
    state().finishIntro();
    expect(state().screen).toBe('mainMenu');
  });

  it('завершення ролика поза екраном ролика нічого не змінює', () => {
    state().finishIntro();
    expect(state().screen).toBe('loading');
    toMenu();
    state().startCampaign();
    state().finishIntro();
    expect(state().screen).toBe('game');
  });

  it('вікна відкриваються лише в головному меню', () => {
    state().showWindow('settings');
    expect(state().openWindow).toBeNull();

    toMenu();
    for (const window of MENU_WINDOWS) {
      state().showWindow(window);
      expect(state().openWindow).toBe(window);
      state().closeWindow();
      expect(state().openWindow).toBeNull();
    }
  });

  it('нова гра закриває вікно й відкриває екран кампанії; меню повертає назад', () => {
    toMenu();
    state().showWindow('newGame');
    state().startCampaign();
    expect(state()).toMatchObject({ screen: 'game', openWindow: null });
    state().returnToMenu();
    expect(state()).toMatchObject({ screen: 'mainMenu', openWindow: null });
  });

  it('повернення у гру зберігає вигляд кампанії, нова кампанія починає з початкового', () => {
    toMenu();
    state().startCampaign();
    const look = { tab: 'settlement', routeTarget: { x: 9, y: 18 }, mapCamera: { x: 100, y: 200 } } as const;
    state().setCampaignLook(look);
    state().returnToMenu();
    state().returnToGame();
    expect(state()).toMatchObject({ screen: 'game', openWindow: null, campaignLook: look });
    state().returnToMenu();
    state().startCampaign();
    expect(state().campaignLook).toEqual({ tab: 'map', routeTarget: null, mapCamera: null });
  });

  it('вихід показує екран прощання', () => {
    toMenu();
    state().showWindow('exit');
    state().exitGame();
    expect(state()).toMatchObject({ screen: 'farewell', openWindow: null });
  });
});

describe('налаштування', () => {
  it('пошкоджені дані замінюються значеннями за замовчуванням по полях', () => {
    expect(sanitizeSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(sanitizeSettings('garbage')).toEqual(DEFAULT_SETTINGS);
    expect(sanitizeSettings({ musicVolume: 30, effectsVolume: 'loud', showIntro: 'yes' })).toEqual({
      musicVolume: 30,
      effectsVolume: DEFAULT_SETTINGS.effectsVolume,
      showIntro: DEFAULT_SETTINGS.showIntro,
    });
    expect(sanitizeSettings({ musicVolume: 150, effectsVolume: -1 })).toEqual(DEFAULT_SETTINGS);
  });

  it('налаштування старого формату без showIntro отримують значення за замовчуванням', () => {
    expect(sanitizeSettings({ musicVolume: 40, effectsVolume: 60 })).toEqual({
      musicVolume: 40,
      effectsVolume: 60,
      showIntro: true,
    });
    expect(sanitizeSettings({ ...DEFAULT_SETTINGS, showIntro: false }).showIntro).toBe(false);
  });

  it('гучність обмежується діапазоном 0–100', () => {
    expect(clampVolume(55.4)).toBe(55);
    expect(clampVolume(-10)).toBe(0);
    expect(clampVolume(140)).toBe(100);
    expect(clampVolume(Number.NaN)).toBe(0);
  });
});

describe('клікабельні зони меню', () => {
  it('є для кожного вікна, у межах зображення й не перекриваються', () => {
    expect(MENU_HOTSPOTS.map((spot) => spot.id)).toEqual([...MENU_WINDOWS]);
    MENU_HOTSPOTS.forEach((spot, index) => {
      expect(spot.x + spot.width).toBeLessThanOrEqual(MAIN_MENU_IMAGE.width);
      expect(spot.y + spot.height).toBeLessThanOrEqual(MAIN_MENU_IMAGE.height);
      const next = MENU_HOTSPOTS[index + 1];
      if (next) expect(spot.y + spot.height).toBeLessThanOrEqual(next.y);
    });
  });

  it('з незакінченою грою першою стає «Повернутися у гру», решта зсувається вниз без накладання', () => {
    expect(menuHotspots(false)).toEqual(MENU_HOTSPOTS);
    const spots = menuHotspots(true);
    expect(spots.map((spot) => spot.id)).toEqual(['resume', ...MENU_WINDOWS]);
    spots.forEach((spot, index) => {
      const next = spots[index + 1];
      if (next) expect(spot.y + spot.height).toBeLessThanOrEqual(next.y);
      // Кожен намальований англійський напис і далі накрито кнопкою.
      const painted = MENU_HOTSPOTS[index];
      if (painted) expect(Math.abs(spot.y - painted.y)).toBeLessThanOrEqual(1);
    });
  });

  it('переводяться у відсотки від розміру зображення', () => {
    expect(hotspotStyle({ id: 'exit', x: 672, y: 384, width: 134.4, height: 76.8 })).toEqual({
      left: '50.0000%',
      top: '50.0000%',
      width: '10.0000%',
      height: '10.0000%',
    });
  });
});
