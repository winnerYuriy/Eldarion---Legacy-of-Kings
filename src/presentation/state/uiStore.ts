import { create } from 'zustand';
import type { GridPosition } from '../../domain/shared/schema';

/**
 * Навігація між екранами та вікнами меню.
 * Це лише UI-стан (TECHNICAL_DESIGN.md §3.5): ігрового стану тут немає.
 */
export type Screen = 'loading' | 'intro' | 'mainMenu' | 'game' | 'farewell';

export const MENU_WINDOWS = ['newGame', 'continue', 'settings', 'extras', 'exit'] as const;
export type MenuWindow = (typeof MENU_WINDOWS)[number];

export type CampaignTab = 'map' | 'settlement';

/**
 * Що гравець бачив у кампанії: вкладка, прокладений маршрут, місце огляду карти.
 * Живе довше за екран кампанії, тож «Повернутися у гру» показує те саме.
 */
export interface CampaignLook {
  readonly tab: CampaignTab;
  readonly routeTarget: GridPosition | null;
  /** Куди гравець сам зсунув карту (пікселі світу); null — огляд на героєві. */
  readonly mapCamera: { readonly x: number; readonly y: number } | null;
}

export interface UiState {
  screen: Screen;
  openWindow: MenuWindow | null;
  campaignLook: CampaignLook;
  /** Завершує завантаження: показує вступний ролик або одразу головне меню. */
  finishLoading: (options: { playIntro: boolean }) => void;
  /** Ролик доіграв, його пропустили або він не відтворився. */
  finishIntro: () => void;
  showWindow: (window: MenuWindow) => void;
  closeWindow: () => void;
  /** Нова або завантажена кампанія — з початкового вигляду. */
  startCampaign: () => void;
  /** Назад до незакінченої гри — туди, звідки вийшли в меню. */
  returnToGame: () => void;
  setCampaignLook: (look: Partial<CampaignLook>) => void;
  returnToMenu: () => void;
  exitGame: () => void;
}

const initialLook: CampaignLook = { tab: 'map', routeTarget: null, mapCamera: null };

export const initialUiState = { screen: 'loading', openWindow: null, campaignLook: initialLook } as const satisfies Pick<
  UiState,
  'screen' | 'openWindow' | 'campaignLook'
>;

export const useUiStore = create<UiState>()((set, get) => ({
  ...initialUiState,

  finishLoading: ({ playIntro }) => {
    if (get().screen === 'loading') set({ screen: playIntro ? 'intro' : 'mainMenu' });
  },

  finishIntro: () => {
    if (get().screen === 'intro') set({ screen: 'mainMenu' });
  },

  showWindow: (window) => {
    if (get().screen === 'mainMenu') set({ openWindow: window });
  },

  closeWindow: () => set({ openWindow: null }),

  startCampaign: () => set({ screen: 'game', openWindow: null, campaignLook: initialLook }),

  returnToGame: () => set({ screen: 'game', openWindow: null }),

  setCampaignLook: (look) => set((state) => ({ campaignLook: { ...state.campaignLook, ...look } })),

  returnToMenu: () => set({ screen: 'mainMenu', openWindow: null }),

  exitGame: () => set({ screen: 'farewell', openWindow: null }),
}));
