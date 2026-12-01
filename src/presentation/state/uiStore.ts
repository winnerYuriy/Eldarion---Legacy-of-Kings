import { create } from 'zustand';

/**
 * Навігація між екранами та вікнами меню.
 * Це лише UI-стан (TECHNICAL_DESIGN.md §3.5): ігрового стану тут немає.
 */
export type Screen = 'loading' | 'intro' | 'mainMenu' | 'game' | 'farewell';

export const MENU_WINDOWS = ['newGame', 'continue', 'settings', 'extras', 'exit'] as const;
export type MenuWindow = (typeof MENU_WINDOWS)[number];

export interface UiState {
  screen: Screen;
  openWindow: MenuWindow | null;
  /** Завершує завантаження: показує вступний ролик або одразу головне меню. */
  finishLoading: (options: { playIntro: boolean }) => void;
  /** Ролик доіграв, його пропустили або він не відтворився. */
  finishIntro: () => void;
  showWindow: (window: MenuWindow) => void;
  closeWindow: () => void;
  startCampaign: () => void;
  returnToMenu: () => void;
  exitGame: () => void;
}

export const initialUiState = { screen: 'loading', openWindow: null } as const satisfies Pick<
  UiState,
  'screen' | 'openWindow'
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

  startCampaign: () => set({ screen: 'game', openWindow: null }),

  returnToMenu: () => set({ screen: 'mainMenu', openWindow: null }),

  exitGame: () => set({ screen: 'farewell', openWindow: null }),
}));
